// Consultas de demandas e cadastros auxiliares usados em várias telas
const db = require('../db');
const { sqlTemFuncao, temFuncao, equipesDoPainel, inteiro, grupoKanban } = require('../helpers');

const SELECT_DEMANDA = `
  SELECT d.*,
         eq.nome AS equipe_nome,
         -- solicitante_externo: alguém de fora do sistema, informado pelo atendente (o usuário em solicitante_id é quem registrou)
         -- sem_solicitante: ainda não definido (solicitante_id é só quem registrou)
         CASE WHEN d.sem_solicitante THEN 'Sem solicitante' ELSE COALESCE(d.solicitante_externo, s.nome) END AS solicitante_nome,
         s.nome AS solicitante_usuario_nome,
         CASE WHEN d.solicitante_externo IS NULL AND NOT d.sem_solicitante THEN s.email END AS solicitante_email,
         se.nome AS solicitante_equipe, ab.nome AS aberta_por_nome, -- equipe de quem pediu (gravada na abertura)
         s.cpf   AS solicitante_cpf, s.voalle_pessoa_id AS solicitante_voalle_pessoa_id,
         r.nome  AS responsavel_nome, r.email AS responsavel_email,
         r.cpf   AS responsavel_cpf, r.voalle_pessoa_id AS responsavel_voalle_pessoa_id,
         c.nome  AS categoria_nome, sc.nome AS subcategoria_nome, it.nome AS item_nome,
         t.nome  AS status_nome, t.encerra AS status_encerra, t.etapa AS status_etapa,
         (SELECT count(*)::int FROM demanda_checklist k WHERE k.demanda_id = d.id) AS checklist_total,
         (SELECT count(*)::int FROM demanda_checklist k WHERE k.demanda_id = d.id AND k.feito) AS checklist_feitos
    FROM demandas d
    JOIN equipes eq          ON eq.id = d.equipe_id
    JOIN usuarios s          ON s.id  = d.solicitante_id
    LEFT JOIN equipes se      ON se.id = d.solicitante_equipe_id
    LEFT JOIN usuarios ab    ON ab.id = d.aberta_por
    LEFT JOIN usuarios r     ON r.id  = d.responsavel_id
    LEFT JOIN categorias c   ON c.id  = d.categoria_id
    LEFT JOIN categorias sc  ON sc.id = d.subcategoria_id
    LEFT JOIN categorias it  ON it.id = d.item_id
    JOIN tipos_andamento t   ON t.id  = d.status_id`;

// Demandas na lixeira (excluida_em preenchido) ficam invisíveis, exceto quando incluirExcluidas = true (restaurar)
async function buscarDemanda(id, executor = db, { incluirExcluidas = false } = {}) {
  const { rows } = await executor.query(
    `${SELECT_DEMANDA} WHERE d.id = $1 AND ($2::boolean OR d.excluida_em IS NULL)`, [id, incluirExcluidas]
  );
  return rows[0] || null;
}

// Filtros: equipeId (painel da equipe) ou solicitanteId (minhas demandas);
// responsavel ('todos' | 'sem' | id), status ('abertas' | 'encerradas' | 'vencidas' | 'todas' | id), q
// Filtro por período (lista da equipe e Kanban): abertura, conclusão e prazo, cada um com "de" e "até" (datas no fuso de São Paulo).
const CAMPOS_PERIODO = { abertura: 'd.criada_em', conclusao: 'd.concluida_em', prazo: 'd.prazo' };
const ROTULOS_PERIODO = { abertura: 'Abertura', conclusao: 'Conclusão', prazo: 'Prazo' };
function dataIso(v) {
  const s = String(v || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = new Date(s + 'T12:00:00Z');
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? '' : s;
}
// Lê o período da query string: { abertura_de, abertura_ate, ..., ativos: [campos com filtro] }
function lerPeriodo(query = {}) {
  const r = { ativos: [] };
  for (const c of Object.keys(CAMPOS_PERIODO)) {
    let de = dataIso(query[c + '_de']);
    let ate = dataIso(query[c + '_ate']);
    if (de && ate && de > ate) [de, ate] = [ate, de];
    r[c + '_de'] = de;
    r[c + '_ate'] = ate;
    if (de || ate) r.ativos.push(c);
  }
  return r;
}
function sqlPeriodo(periodo, p) {
  const w = [];
  if (!periodo) return w;
  for (const [c, col] of Object.entries(CAMPOS_PERIODO)) {
    const expr = c === 'prazo' ? col : `(${col} AT TIME ZONE 'America/Sao_Paulo')::date`;
    if (periodo[c + '_de']) w.push(`${expr} >= ${p(periodo[c + '_de'])}::date`);
    if (periodo[c + '_ate']) w.push(`${expr} <= ${p(periodo[c + '_ate'])}::date`);
  }
  return w;
}

// todas: true = de todas as equipes (só para quem tem a função "Ver todas as demandas"; equipeId vira filtro opcional)
// escopo: { atende: [ids], supervisiona: [ids] } (helpers.escopoPainel, tela Demandas): as demandas que as equipes em que
// a pessoa atende recebem + as que as equipes que ela supervisiona recebem ou os membros delas abriram (helpers.supervisiona)
// Filtros extras da lista, também usados nas métricas (dashboards.js). p(valor) devolve o parâmetro ($n)
function sqlFiltrosExtras({ tipo = null, categoria = null, solicitante = null } = {}, p) {
  const w = [];
  if (/^\d+$/.test(String(tipo || ''))) w.push(`d.categoria_id = ${p(Number(tipo))}`);
  if (/^\d+$/.test(String(categoria || ''))) w.push(`d.subcategoria_id = ${p(Number(categoria))}`);
  if (/^\d+$/.test(String(solicitante || ''))) w.push(`d.solicitante_id = ${p(Number(solicitante))} AND NOT d.sem_solicitante AND d.solicitante_externo IS NULL`);
  return w;
}
// Filtro (WHERE) das listas de demandas; null quando o recorte não tem nenhuma equipe (lista vazia)
// Filtros extras da lista Demandas da equipe: tipo (categoria principal), categoria (subcategoria), solicitante (usuário).
// status também aceita 'a_vencer' (abertas com prazo de hoje até DIAS_A_VENCER dias) e 'entregues_atraso'
// (encerradas depois do prazo: dia da conclusão, em São Paulo, maior que o prazo).
const DIAS_A_VENCER = 7;
function filtroDemandas({ equipeId = null, solicitanteId = null, todas = false, escopo = null, responsavel = 'todos', status = 'abertas', q = '', periodo = null, tipo = null, categoria = null, solicitante = null } = {}) {
  const where = [];
  const params = [];
  const p = (v) => { params.push(v); return `$${params.length}`; };

  if (!equipeId && !solicitanteId && !todas && !escopo) throw new Error('listarDemandas exige equipeId, solicitanteId, escopo ou todas');
  if (escopo && !escopo.atende.length && !escopo.supervisiona.length) return null;
  where.push('d.excluida_em IS NULL'); // lixeira não aparece nas listas
  if (escopo) where.push(sqlEscopo(p(escopo.atende), p(escopo.supervisiona)));
  if (equipeId) where.push(`d.equipe_id = ${p(equipeId)}`);
  if (solicitanteId) where.push(`d.solicitante_id = ${p(solicitanteId)} AND NOT d.sem_solicitante`); // sem solicitante não é "minha"

  if (responsavel === 'sem') where.push('d.responsavel_id IS NULL');
  else if (/^\d+$/.test(String(responsavel))) where.push(`d.responsavel_id = ${p(Number(responsavel))}`);

  if (status === 'abertas') where.push('NOT d.encerrada');
  else if (status === 'encerradas') where.push('d.encerrada');
  else if (status === 'vencidas') where.push("NOT d.encerrada AND d.prazo < (now() AT TIME ZONE 'America/Sao_Paulo')::date");
  else if (status === 'a_vencer') where.push(`NOT d.encerrada AND d.prazo BETWEEN (now() AT TIME ZONE 'America/Sao_Paulo')::date AND (now() AT TIME ZONE 'America/Sao_Paulo')::date + ${p(DIAS_A_VENCER)}::int`);
  else if (status === 'entregues_atraso') where.push("d.encerrada AND d.prazo IS NOT NULL AND d.concluida_em IS NOT NULL AND (d.concluida_em AT TIME ZONE 'America/Sao_Paulo')::date > d.prazo");
  else if (/^\d+$/.test(String(status))) where.push(`d.status_id = ${p(Number(status))}`);

  if (q) {
    const termo = p(`%${q}%`);
    const conds = [
      `d.titulo ILIKE ${termo}`, `d.descricao ILIKE ${termo}`, `s.nome ILIKE ${termo}`, `COALESCE(d.solicitante_externo, '') ILIKE ${termo}`,
      `COALESCE(d.voalle_protocolo, '') ILIKE ${termo}`,
    ];
    const num = q.replace(/^#/, '');
    if (/^\d+$/.test(num)) conds.push(`d.id = ${p(Number(num))}`);
    where.push(`(${conds.join(' OR ')})`);
  }
  where.push(...sqlFiltrosExtras({ tipo, categoria, solicitante }, p));
  where.push(...sqlPeriodo(periodo, p));
  return { where, params, p };
}

// Ordem da lista (Demandas da equipe › Ordenar por). Padrão: abertas primeiro e o prazo mais próximo do vencimento
const ORDENS_LISTA = {
  prazo: { nome: 'Prazo mais próximo do vencimento', sql: 'd.encerrada, d.prazo NULLS LAST, d.criada_em DESC' },
  recentes: { nome: 'Abertas mais recentemente', sql: 'd.criada_em DESC' },
  antigas: { nome: 'Abertas há mais tempo', sql: 'd.criada_em ASC' },
  prioridade: { nome: 'Prioridade (mais alta primeiro)', sql: 'd.encerrada, d.peso DESC NULLS LAST, d.prazo NULLS LAST' },
};

// Opções dos filtros Tipo de solicitação, Categoria e Solicitante: só o que aparece nas demandas do recorte
// (mesmo escopo da lista, sem os outros filtros), para a lista de escolhas não trazer o que não existe ali.
async function opcoesFiltrosLista(recorte) {
  const filtro = filtroDemandas({ ...recorte, status: 'todas' });
  if (!filtro) return { tipos: [], categorias: [], solicitantes: [] };
  const w = filtro.where.join(' AND ');
  const [tipos, categorias, solicitantes] = await Promise.all([
    db.query(`SELECT DISTINCT c.id, c.nome FROM demandas d JOIN categorias c ON c.id = d.categoria_id WHERE ${w} ORDER BY c.nome`, filtro.params),
    db.query(`SELECT DISTINCT c.id, c.nome, c.categoria_pai_id AS tipo_id FROM demandas d JOIN categorias c ON c.id = d.subcategoria_id WHERE ${w} ORDER BY c.nome`, filtro.params),
    db.query(`SELECT DISTINCT u.id, u.nome FROM demandas d JOIN usuarios u ON u.id = d.solicitante_id
               WHERE ${w} AND NOT d.sem_solicitante AND d.solicitante_externo IS NULL ORDER BY u.nome`, filtro.params),
  ]);
  return { tipos: tipos.rows, categorias: categorias.rows, solicitantes: solicitantes.rows };
}

// Lista de demandas (uma página: limite/offset; padrão as 500 primeiras)
async function listarDemandas(opcoes = {}) {
  const filtro = filtroDemandas(opcoes);
  if (!filtro) return [];
  const { where, params, p } = filtro;
  const limite = Math.min(500, Math.max(1, parseInt(opcoes.limite, 10) || 500));
  const offset = Math.max(0, parseInt(opcoes.offset, 10) || 0);
  const ordem = ORDENS_LISTA[opcoes.ordem] ? ORDENS_LISTA[opcoes.ordem].sql : ORDENS_LISTA.prazo.sql;
  const sql = `${SELECT_DEMANDA}
    WHERE ${where.join(' AND ')}
    ORDER BY ${ordem}, d.id DESC
    LIMIT ${p(limite)} OFFSET ${p(offset)}`;
  const { rows } = await db.query(sql, params);
  return rows;
}

// Página da lista: pagina (1..paginas, ajustada se passou do fim), paginas, offset, primeiro/ultimo (1–30 de 64)
function paginacao(total, porPagina, paginaPedida) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const pagina = Math.min(paginas, Math.max(1, parseInt(paginaPedida, 10) || 1));
  const offset = (pagina - 1) * porPagina;
  return { total, porPagina, pagina, paginas, offset, primeiro: total ? offset + 1 : 0, ultimo: Math.min(total, offset + porPagina) };
}

// Quantas demandas a lista tem ao todo (mesmos filtros de listarDemandas), para a paginação
async function contarDemandas(opcoes = {}) {
  const filtro = filtroDemandas(opcoes);
  if (!filtro) return 0;
  const { rows: [r] } = await db.query(
    `SELECT COUNT(*)::int AS n FROM demandas d
       JOIN equipes eq ON eq.id = d.equipe_id JOIN usuarios s ON s.id = d.solicitante_id JOIN tipos_andamento t ON t.id = d.status_id
      WHERE ${filtro.where.join(' AND ')}`,
    filtro.params
  );
  return r.n;
}

// Kanban: abertas + finalizadas nos últimos DIAS_FINALIZADAS dias, na ordem organizada pelo responsável.
// Coluna: encerrada = finalizadas; senão a etapa do tipo de andamento (nao_iniciada | andamento).
const DIAS_FINALIZADAS = 30;
// Kanban INDIVIDUAL: só as demandas das equipes em que o usuário atende (equipeIds) e de que ele é o responsável
// Com filtro por período, a regra dos DIAS_FINALIZADAS não vale: as finalizadas seguem o período escolhido.
async function listarKanban(equipeIds, usuarioId, periodo = null) {
  if (!Array.isArray(equipeIds) || !usuarioId) throw new Error('listarKanban exige equipeIds e usuarioId');
  const params = [];
  const p = (v) => { params.push(v); return `$${params.length}`; };
  const where = [`d.equipe_id = ANY(${p(equipeIds)}::int[])`, 'd.excluida_em IS NULL', `d.responsavel_id = ${p(usuarioId)}`];
  if (periodo && periodo.ativos.length) where.push(...sqlPeriodo(periodo, p));
  else where.push(`(NOT d.encerrada OR d.concluida_em >= now() - make_interval(days => ${p(DIAS_FINALIZADAS)}::int))`);
  const { rows } = await db.query(
    `${SELECT_DEMANDA}
      WHERE ${where.join(' AND ')}
      ORDER BY d.kanban_posicao NULLS LAST, d.prazo NULLS LAST, d.criada_em
      LIMIT 1000`,
    params
  );
  const colunas = { nao_iniciada: [], andamento: [], finalizada: [] };
  for (const d of rows) {
    if (d.encerrada) colunas.finalizada.push(d);
    else if (d.status_etapa === 'nao_iniciada') colunas.nao_iniciada.push(d);
    else colunas.andamento.push(d);
  }
  return colunas;
}

// Grava a ordem de uma coluna do Kanban (só demandas das equipes do usuário, fora da lixeira e de que ele é o responsável)
async function salvarOrdemKanban(equipeIds, usuarioId, ids) {
  const { rowCount } = await db.query(
    `UPDATE demandas d SET kanban_posicao = o.pos
       FROM unnest($2::int[]) WITH ORDINALITY AS o(id, pos)
      WHERE d.id = o.id AND d.equipe_id = ANY($1::int[]) AND d.responsavel_id = $3 AND d.excluida_em IS NULL`,
    [equipeIds, ids, usuarioId]
  );
  return rowCount;
}

// Grava a posição dos cards de um grupo (ordem = prazo, prioridade ou recentes), com as mesmas travas. O grupo sai da
// própria demanda: mesmo com ids de grupos diferentes, nenhum card passa para fora do seu
async function salvarOrdemGrupo(equipeIds, usuarioId, ordem, ids) {
  const { rows } = await db.query(
    `SELECT id, prazo, peso, criada_em FROM demandas
      WHERE id = ANY($2::int[]) AND equipe_id = ANY($1::int[]) AND responsavel_id = $3 AND excluida_em IS NULL`, [equipeIds, ids, usuarioId]);
  const posicoes = rows.map((d) => ({ id: d.id, v: { [ordem]: { g: grupoKanban(ordem, d).grupo, p: ids.indexOf(d.id) + 1 } } }));
  await db.query(
    `UPDATE demandas d SET kanban_grupos = COALESCE(d.kanban_grupos, '{}'::jsonb) || x.v
       FROM jsonb_to_recordset($1::jsonb) AS x(id int, v jsonb) WHERE d.id = x.id`, [JSON.stringify(posicoes)]);
  return rows.length;
}

// Membros (ativos, com a função Atender demandas) de uma equipe ou de uma lista de equipes
async function listarEquipe(equipe) {
  const ids = Array.isArray(equipe) ? equipe : [equipe];
  const { rows } = await db.query(
    `SELECT id, nome, perfil, email FROM usuarios
      WHERE ativo AND ${sqlTemFuncao('atendimento')}
        AND EXISTS (SELECT 1 FROM usuario_equipes ue WHERE ue.usuario_id = usuarios.id AND ue.equipe_id = ANY($1::int[]))
      ORDER BY nome`,
    [ids]
  );
  return rows;
}

// Recorte da tela Demandas (parâmetros int[]): recebidas pelas equipes em que atende (pAtende) + recebidas pelas
// supervisionadas ou abertas por membros delas (pSupervisiona; mesma regra de helpers.supervisiona)
function sqlEscopo(pAtende, pSupervisiona) {
  return `(d.equipe_id = ANY(${pAtende}::int[]) OR d.equipe_id = ANY(${pSupervisiona}::int[]) OR d.solicitante_equipe_id = ANY(${pSupervisiona}::int[]))`;
}

// Equipes ativas. recebem: true = só as que recebem chamados (Abrir chamado)
async function listarEquipesAtivas({ recebem = false } = {}) {
  const { rows } = await db.query(
    `SELECT id, nome, recebe_chamados, voalle_abertura_automatica FROM equipes WHERE ativo ${recebem ? 'AND recebe_chamados' : ''} ORDER BY nome`
  );
  return rows;
}

// Equipes das telas Demandas da equipe e Apresentações (com "Ver todas as demandas", também as outras que recebem chamados)
async function equipesDaLista(usuario) {
  const todas = temFuncao(usuario, 'demandas.ver_todas') ? await listarEquipesAtivas({ recebem: true }) : null;
  return { equipes: equipesDoPainel(usuario, { todas }), todas: !!todas };
}
// Filtro Equipe da tela: uma das equipes da pessoa (ou null = todas)
function equipeEscolhida(equipes, valor) {
  const id = inteiro(valor);
  return equipes.some((e) => e.id === id) ? id : null;
}

async function listarTiposAndamento({ somenteAtivos = true } = {}) {
  const { rows } = await db.query(
    `SELECT * FROM tipos_andamento ${somenteAtivos ? 'WHERE ativo' : ''} ORDER BY ordem, nome`
  );
  return rows;
}

// Categorias ativas da equipe (ou comuns a todas) em árvore de 3 níveis:
// [{ id, nome, subcategorias: [{ id, nome, itens: [...] }] }]
async function arvoreCategorias(equipeId) {
  const { rows } = await db.query(
    'SELECT * FROM categorias WHERE ativo AND (equipe_id IS NULL OR equipe_id = $1) ORDER BY nome',
    [equipeId]
  );
  const pais = rows.filter((c) => !c.categoria_pai_id);
  const filhos = (id) => rows.filter((x) => x.categoria_pai_id === id);
  return pais.map((c) => ({ ...c, subcategorias: filhos(c.id).map((s) => ({ ...s, itens: filhos(s.id) })) }));
}

async function statusInicial(executor = db) {
  const { rows } = await executor.query(
    "SELECT id FROM tipos_andamento WHERE ativo AND NOT encerra ORDER BY (nome = 'Recebida') DESC, ordem LIMIT 1"
  );
  if (!rows[0]) throw new Error('Cadastre ao menos um tipo de andamento que não encerre a demanda.');
  return rows[0].id;
}

module.exports = {
  buscarDemanda, listarDemandas, contarDemandas, paginacao, opcoesFiltrosLista, ORDENS_LISTA, DIAS_A_VENCER, listarKanban, lerPeriodo, ROTULOS_PERIODO, salvarOrdemKanban, salvarOrdemGrupo, DIAS_FINALIZADAS, listarEquipe, listarEquipesAtivas, equipesDaLista, equipeEscolhida, sqlEscopo, sqlFiltrosExtras, listarTiposAndamento, arvoreCategorias, statusInicial,
};
