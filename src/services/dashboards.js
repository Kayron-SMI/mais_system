// Métricas dos dashboards. Sempre fora da lixeira e dentro de um recorte de equipes:
// - { escopo: { atende, supervisiona } } (tela Dashboards, helpers.escopoPainel): as demandas que as equipes em que a
//   pessoa atende recebem + as que as equipes que ela supervisiona recebem ou os membros delas abrem;
// - { todas: true } (função "Dashboards de todas as equipes", área Acompanhamento): todas as equipes. Junto com o escopo,
//   escolher no filtro uma equipe que a pessoa supervisiona traz também as demandas abertas pelos integrantes dela.
// Com mais de uma equipe no recorte, a equipe vira um filtro opcional (filtrosBrutos.equipe) e aparece a quebra "Por equipe".
// extra: filtros das Apresentações que a tela não tem ({ responsavel, tipo, categoria, solicitante, aVencer: dias,
//   ateDia: só o que foi aberto ou entregue até esse dia de cada mês, para comparar com um mês em andamento }).
// soSerie: devolve só { serie } (o histórico das Apresentações não usa os indicadores nem as quebras).
// "Entregue" = demanda encerrada, contada na data de conclusão (fuso de São Paulo).
// Situação de entrega de cada demanda:
//   em dia   = encerrada até o dia do prazo, ou aberta com prazo de hoje em diante;
//   atrasada = encerrada depois do prazo, ou aberta com o prazo já vencido;
//   sem prazo = não tem prazo.
// Filtros: agrupamento (semanal/mensal/anual), período (de/até), status, situação de entrega e atendente (responsável).
const db = require('../db');
const { hoje, diasAvisoPrazo, sqlTemFuncao } = require('../helpers');
const { sqlEscopo, sqlFiltrosExtras } = require('./demandas');

const TZ = 'America/Sao_Paulo';
const AGRUPAMENTOS = {
  semanal: { unidade: 'week', qtd: 12, nome: 'Semanal', padrao: 'últimas 12 semanas' },
  mensal: { unidade: 'month', qtd: 12, nome: 'Mensal', padrao: 'últimos 12 meses' },
  anual: { unidade: 'year', qtd: 5, nome: 'Anual', padrao: 'últimos 5 anos' },
};
const ENTREGAS = { todas: 'Todas', em_dia: 'Em dia', atrasada: 'Atrasadas', sem_prazo: 'Sem prazo' };
const MAX_PERIODOS = 60; // máximo de pontos no gráfico
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MAX_ITENS = 8; // por quebra; o resto vira "Outros"
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;

function rotulo(unidade, ini) {
  const [a, m, d] = ini.split('-');
  if (unidade === 'week') return `${d}/${m}`;
  if (unidade === 'month') return `${MESES[Number(m) - 1]}/${a.slice(2)}`;
  return a;
}

const LOCAL = (col) => `(${col} AT TIME ZONE '${TZ}')`;
const ENTREGUE = 'd.encerrada AND d.concluida_em IS NOT NULL';
const NO_PRAZO = `d.prazo IS NOT NULL AND ${LOCAL('d.concluida_em')}::date <= d.prazo`;
const ATRASADA = `d.prazo IS NOT NULL AND ${LOCAL('d.concluida_em')}::date > d.prazo`;
// Situação de entrega de qualquer demanda (aberta ou encerrada); $hoje é o parâmetro da data de hoje
const SITUACAO = (hojeParam) => `CASE
    WHEN d.prazo IS NULL THEN 'sem_prazo'
    WHEN d.encerrada THEN CASE WHEN ${LOCAL('COALESCE(d.concluida_em, d.atualizada_em)')}::date <= d.prazo THEN 'em_dia' ELSE 'atrasada' END
    WHEN d.prazo < ${hojeParam}::date THEN 'atrasada'
    ELSE 'em_dia' END`;

const QUEBRAS = {
  equipe: { titulo: 'Por equipe', expr: "COALESCE(eq.nome, 'Sem equipe')", soTodas: true },
  solicitante: { titulo: 'Por equipe do solicitante', expr: "COALESCE(se.nome, 'Sem equipe')" }, // equipe gravada na abertura
  pessoa: { titulo: 'Por pessoa (responsável)', expr: "COALESCE(r.nome, 'Sem responsável')" },
  categoria: { titulo: 'Por tipo de solicitação (categoria)', expr: "COALESCE(c.nome, 'Sem categoria')" },
  subcategoria: {
    titulo: 'Por subcategoria',
    expr: "CASE WHEN sc.id IS NULL THEN COALESCE(c.nome || ' (sem subcategoria)', 'Sem categoria') ELSE c.nome || ' › ' || sc.nome END",
  },
};

function juntarOutros(linhas) {
  if (linhas.length <= MAX_ITENS) return linhas;
  const resto = linhas.slice(MAX_ITENS - 1);
  const outros = resto.reduce((acc, l) => {
    acc.no_prazo += l.no_prazo; acc.atrasadas += l.atrasadas; acc.sem_prazo += l.sem_prazo; acc.total += l.total;
    return acc;
  }, { nome: `Outros (${resto.length})`, no_prazo: 0, atrasadas: 0, sem_prazo: 0, total: 0 });
  return [...linhas.slice(0, MAX_ITENS - 1), outros];
}

// Soma/subtrai unidades a uma data 'AAAA-MM-DD' (UTC, sem fuso)
function somar(data, unidade, n) {
  const d = new Date(data + 'T00:00:00Z');
  if (unidade === 'week') d.setUTCDate(d.getUTCDate() + 7 * n);
  else if (unidade === 'month') d.setUTCMonth(d.getUTCMonth() + n);
  else d.setUTCFullYear(d.getUTCFullYear() + n);
  return d.toISOString().slice(0, 10);
}
function inicioDaUnidade(data, unidade) {
  const d = new Date(data + 'T00:00:00Z');
  if (unidade === 'week') d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // segunda-feira
  else if (unidade === 'month') d.setUTCDate(1);
  else { d.setUTCMonth(0); d.setUTCDate(1); }
  return d.toISOString().slice(0, 10);
}

// Normaliza os filtros recebidos da tela
function lerFiltros(q = {}, tiposValidos = [], atendentesValidos = [], equipesValidas = []) {
  const agrupamento = AGRUPAMENTOS[q.agrupamento || q.periodo] ? (q.agrupamento || q.periodo) : 'mensal';
  const { unidade, qtd } = AGRUPAMENTOS[agrupamento];
  const dataHoje = hoje();
  const avisos = [];
  let ate = DATA_RE.test(q.ate || '') ? q.ate : dataHoje;
  let de = DATA_RE.test(q.de || '') ? q.de : somar(inicioDaUnidade(ate, unidade), unidade, -(qtd - 1));
  if (de > ate) { [de, ate] = [ate, de]; avisos.push('A data inicial era maior que a final: as datas foram invertidas.'); }
  const minimo = somar(inicioDaUnidade(ate, unidade), unidade, -(MAX_PERIODOS - 1));
  if (de < minimo) { de = minimo; avisos.push(`Período longo demais para o agrupamento ${AGRUPAMENTOS[agrupamento].nome.toLowerCase()}: mostrando os últimos ${MAX_PERIODOS} pontos. Use um agrupamento maior.`); }
  let status = String(q.status || 'todos');
  if (!['todos', 'abertas', 'encerradas'].includes(status) && !tiposValidos.includes(Number(status))) status = 'todos';
  const entrega = ENTREGAS[q.entrega] ? q.entrega : 'todas';
  let responsavel = String(q.responsavel || 'todos');
  if (responsavel !== 'todos' && responsavel !== 'sem' && !atendentesValidos.includes(Number(responsavel))) responsavel = 'todos';
  const personalizado = !!(q.de || q.ate);
  const equipe = equipesValidas.includes(Number(q.equipe)) ? Number(q.equipe) : null;
  return { agrupamento, unidade, de, ate, status, entrega, responsavel, equipe, avisos, personalizado };
}

async function metricas(filtrosBrutos = {}, { todas = false, escopo = null, extra = null, soSerie = false } = {}) {
  if (!todas && !escopo) throw new Error('metricas exige escopo ou todas: true');
  const { rows: tipos } = await db.query('SELECT id, nome, encerra FROM tipos_andamento WHERE ativo ORDER BY ordem, nome');
  // Equipes do filtro: todas = as que recebem chamados; escopo = as em que atende e as que supervisiona
  // (inclusive as que só abrem chamados)
  const supEscopo = escopo ? escopo.supervisiona : [];
  const { rows: equipes } = todas
    ? await db.query('SELECT id, nome FROM equipes WHERE ativo AND (recebe_chamados OR id = ANY($1::int[])) ORDER BY nome', [supEscopo])
    : await db.query('SELECT id, nome FROM equipes WHERE ativo AND id = ANY($1::int[]) ORDER BY nome', [[...escopo.atende, ...escopo.supervisiona]]);
  // A equipe escolhida no filtro (se houver) restringe o resto
  const escolhida = equipes.some((e) => e.id === Number(filtrosBrutos.equipe)) ? Number(filtrosBrutos.equipe) : null;
  const so = (ids) => (escolhida ? ids.filter((id) => id === escolhida) : ids);
  // $1 = equipes que recebem (null = todas, sem filtro); $6 = supervisionadas (recebidas + abertas por membros)
  const idsAtende = todas ? (escolhida ? [escolhida] : null) : so(escopo.atende);
  const idsSup = todas ? (escolhida && supEscopo.includes(escolhida) ? [escolhida] : []) : so(escopo.supervisiona);
  const RECORTE = (pA, pS) => `(${pA}::int[] IS NULL OR ${sqlEscopo(pA, pS)})`;
  // Atendentes das equipes do recorte + quem já foi responsável por demandas dele (mesmo que tenha saído da equipe)
  const { rows: atendentes } = await db.query(
    `SELECT u.id, u.nome,
            (SELECT string_agg(e.nome, ', ' ORDER BY e.nome) FROM usuario_equipes ue JOIN equipes e ON e.id = ue.equipe_id AND e.recebe_chamados WHERE ue.usuario_id = u.id) AS equipe_nome
       FROM usuarios u
      WHERE (EXISTS (SELECT 1 FROM usuario_equipes ue JOIN equipes e ON e.id = ue.equipe_id AND e.recebe_chamados
                      WHERE ue.usuario_id = u.id AND ($1::int[] IS NULL OR ue.equipe_id = ANY($1::int[]) OR ue.equipe_id = ANY($2::int[])))
             AND ${sqlTemFuncao('atendimento', 'u')} AND u.excluido_em IS NULL)
         OR u.id IN (SELECT d.responsavel_id FROM demandas d WHERE ${RECORTE('$1', '$2')} AND d.excluida_em IS NULL AND d.responsavel_id IS NOT NULL)
      ORDER BY u.nome`,
    [idsAtende, idsSup]
  );
  const f = lerFiltros(filtrosBrutos, tipos.map((t) => t.id), atendentes.map((a) => a.id), equipes.map((e) => e.id));
  const dataHoje = hoje();

  // Filtro base (recorte de equipes, lixeira, status, atendente, situação de entrega) num CTE reaproveitado em todas as consultas
  const params = [idsAtende, f.unidade, f.de, f.ate, dataHoje, idsSup];
  const conds = [RECORTE('$1', '$6'), 'd.excluida_em IS NULL'];
  if (f.status === 'abertas') conds.push('NOT d.encerrada');
  else if (f.status === 'encerradas') conds.push('d.encerrada');
  else if (f.status !== 'todos') { params.push(Number(f.status)); conds.push(`d.status_id = $${params.length}`); }
  if (f.responsavel === 'sem') conds.push('d.responsavel_id IS NULL');
  else if (f.responsavel !== 'todos') { params.push(Number(f.responsavel)); conds.push(`d.responsavel_id = $${params.length}`); }
  if (extra) {
    const p = (v) => { params.push(v); return `$${params.length}`; };
    conds.push(...sqlFiltrosExtras(extra, p));
    if (extra.responsavel === 'sem') conds.push('d.responsavel_id IS NULL');
    else if (/^\d+$/.test(String(extra.responsavel))) conds.push(`d.responsavel_id = ${p(Number(extra.responsavel))}`);
    if (extra.aVencer) conds.push(`d.prazo BETWEEN $5::date AND $5::date + ${p(extra.aVencer)}::int`);
  }
  let ateDia = () => '';
  if (extra && extra.ateDia) { params.push(extra.ateDia); const n = `$${params.length}::int`; ateDia = (col) => ` AND EXTRACT(DAY FROM ${LOCAL(col)}) <= ${n}`; }
  let condEntrega = 'TRUE';
  if (f.entrega !== 'todas') { params.push(f.entrega); condEntrega = `situacao = $${params.length}`; }
  // A base já traz a situação de entrega, o período (unidade do agrupamento) e se cai na janela:
  // assim toda consulta usa os mesmos parâmetros ($1 a $5)
  const BASE = `base AS (SELECT * FROM (
      SELECT d.*, ${SITUACAO('$5')} AS situacao,
             date_trunc($2, ${LOCAL('d.criada_em')}) AS per_abertura,
             date_trunc($2, ${LOCAL('d.concluida_em')}) AS per_entrega,
             (${LOCAL('d.criada_em')}::date BETWEEN $3::date AND $4::date${ateDia('d.criada_em')}) AS jan_abertura,
             COALESCE(${LOCAL('d.concluida_em')}::date BETWEEN $3::date AND $4::date${ateDia('d.concluida_em')}, FALSE) AS jan_entrega
        FROM demandas d WHERE ${conds.join(' AND ')}) x WHERE ${condEntrega})`;
  const NA_JANELA = (col) => (col === 'd.criada_em' ? 'd.jan_abertura' : 'd.jan_entrega');

  // Série por período: abertas e entregues (no prazo / atrasadas / sem prazo)
  const { rows: serie } = await db.query(
    `WITH ${BASE}, b AS (
       SELECT generate_series(date_trunc($2, $3::date), date_trunc($2, $4::date), ('1 ' || $2)::interval) AS ini
     )
     SELECT to_char(b.ini, 'YYYY-MM-DD') AS ini,
            (SELECT count(*)::int FROM base d WHERE d.per_abertura = b.ini AND ${NA_JANELA('d.criada_em')}) AS abertas,
            (SELECT count(*)::int FROM base d WHERE ${ENTREGUE} AND d.per_entrega = b.ini AND ${NA_JANELA('d.concluida_em')} AND ${NO_PRAZO}) AS no_prazo,
            (SELECT count(*)::int FROM base d WHERE ${ENTREGUE} AND d.per_entrega = b.ini AND ${NA_JANELA('d.concluida_em')} AND ${ATRASADA}) AS atrasadas,
            (SELECT count(*)::int FROM base d WHERE ${ENTREGUE} AND d.per_entrega = b.ini AND ${NA_JANELA('d.concluida_em')} AND d.prazo IS NULL) AS sem_prazo
       FROM b ORDER BY b.ini`,
    params
  );
  for (const s of serie) {
    s.rotulo = rotulo(f.unidade, s.ini);
    s.entregues = s.no_prazo + s.atrasadas + s.sem_prazo;
  }

  if (soSerie) return { serie };

  // Indicadores do período e da situação atual (com os mesmos filtros de status e entrega)
  params.push(diasAvisoPrazo());
  const pDias = `$${params.length}`;
  const { rows: [k] } = await db.query(
    `WITH ${BASE}
     SELECT
       count(*) FILTER (WHERE ${NA_JANELA('d.criada_em')})::int AS abertas,
       count(*) FILTER (WHERE ${ENTREGUE} AND ${NA_JANELA('d.concluida_em')})::int AS entregues,
       count(*) FILTER (WHERE ${ENTREGUE} AND ${NA_JANELA('d.concluida_em')} AND ${NO_PRAZO})::int AS no_prazo,
       count(*) FILTER (WHERE ${ENTREGUE} AND ${NA_JANELA('d.concluida_em')} AND ${ATRASADA})::int AS atrasadas,
       avg(EXTRACT(EPOCH FROM (d.concluida_em - d.criada_em)) / 86400)
         FILTER (WHERE ${ENTREGUE} AND ${NA_JANELA('d.concluida_em')}) AS tempo_medio,
       count(*) FILTER (WHERE NOT d.encerrada)::int AS em_aberto,
       count(*) FILTER (WHERE NOT d.encerrada AND d.prazo < $5::date)::int AS vencidas,
       count(*) FILTER (WHERE NOT d.encerrada AND d.prazo BETWEEN $5::date AND $5::date + ${pDias}::int)::int AS vencem_logo
     FROM base d`,
    params
  );
  params.pop();
  const comPrazo = k.no_prazo + k.atrasadas;
  const indicadores = {
    ...k,
    pct_no_prazo: comPrazo ? Math.round((k.no_prazo / comPrazo) * 100) : null,
    tempo_medio: k.tempo_medio === null ? null : Number(k.tempo_medio),
  };

  // Quebras das entregues no período
  const quebras = {};
  for (const [chave, q] of Object.entries(QUEBRAS)) {
    if (q.soTodas && (equipes.length < 2 || escolhida)) continue; // "Por equipe": só juntando várias equipes
    const { rows } = await db.query(
      `WITH ${BASE}
       SELECT ${q.expr} AS nome,
              count(*) FILTER (WHERE ${NO_PRAZO})::int AS no_prazo,
              count(*) FILTER (WHERE ${ATRASADA})::int AS atrasadas,
              count(*) FILTER (WHERE d.prazo IS NULL)::int AS sem_prazo,
              count(*)::int AS total
         FROM base d
         JOIN usuarios s ON s.id = d.solicitante_id
         LEFT JOIN equipes se ON se.id = d.solicitante_equipe_id
         LEFT JOIN usuarios r ON r.id = d.responsavel_id
         LEFT JOIN categorias c ON c.id = d.categoria_id
         LEFT JOIN categorias sc ON sc.id = d.subcategoria_id
         LEFT JOIN equipes eq ON eq.id = d.equipe_id
        WHERE ${ENTREGUE} AND ${NA_JANELA('d.concluida_em')}
        GROUP BY 1 ORDER BY total DESC, nome`,
      params
    );
    quebras[chave] = { titulo: q.titulo, linhas: juntarOutros(rows) };
  }

  return {
    filtros: f, agrupamentos: AGRUPAMENTOS, entregas: ENTREGAS, tipos, atendentes, equipes, todas, serie, indicadores, quebras,
  };
}

// SVGs dos dois gráficos do dashboard (tendência e prazo), usados pela tela da equipe e pela de todas as equipes
function graficosDashboard(m) {
  const graficos = require('./graficos');
  return {
    svgTendencia: graficos.linhas(m.serie, [
      { chave: 'abertas', nome: 'Abertas', classe: 's1' }, { chave: 'entregues', nome: 'Entregues', classe: 's2' },
    ], 'Demandas abertas e entregues por período'),
    svgPrazo: graficos.colunas(m.serie, [
      { chave: 'no_prazo', nome: 'No prazo', classe: 'ok' }, { chave: 'atrasadas', nome: 'Atrasadas', classe: 'atraso' },
      { chave: 'sem_prazo', nome: 'Sem prazo', classe: 'neutro' },
    ], 'Entregues por período: no prazo, atrasadas e sem prazo'),
  };
}

module.exports = { metricas, graficosDashboard, lerFiltros, AGRUPAMENTOS, ENTREGAS };
