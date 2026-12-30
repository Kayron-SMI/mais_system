// O que as Apresentações trazem da tela Dashboards: os mesmos indicadores, a tendência (abertas e entregues), as entregas
// dentro do prazo e atrasadas e as quebras por equipe, pessoa e tipo. As contas são as de dashboards.js (metricas), com
// os filtros da apresentação; aqui só se escolhe o período de cada gráfico e se montam as opções para pptx.js.
const { metricas } = require('./dashboards');
const { DIAS_A_VENCER } = require('./demandas');
const { corta } = require('./apresentacao-texto');
const { hoje } = require('../helpers');

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
// Situações da lista que não existem na tela Dashboards, traduzidas para os filtros dela
const STATUS = {
  todas: { status: 'todos' }, vencidas: { status: 'abertas', entrega: 'atrasada' }, a_vencer: { status: 'abertas' }, entregues_atraso: { status: 'encerradas', entrega: 'atrasada' },
};
const soma = (lista, campo) => lista.reduce((a, i) => a + i[campo], 0);

// Do primeiro ponto com alguma demanda até o fim; null com menos de dois
function montarSerie(serie, { nome, unidade, dataHoje }) {
  const primeiro = serie.findIndex((s) => s.abertas || s.entregues);
  const pontos = (primeiro < 0 ? [] : serie.slice(primeiro)).map((s) => {
    const mes = MESES[Number(s.ini.slice(5, 7)) - 1];
    return { ...s, rotulo: unidade === 'mes' ? mes.slice(0, 3) : s.rotulo, completo: unidade === 'mes' ? mes : `semana de ${s.rotulo}` };
  });
  if (pontos.length < 2) return null;
  const { ini } = pontos[pontos.length - 1];
  const parcial = unidade === 'mes' ? ini.slice(0, 7) === dataHoje.slice(0, 7) : (Date.parse(dataHoje) - Date.parse(ini)) / 864e5 < 6;
  return { nome, unidade, parcial, pontos, abertas: soma(pontos, 'abertas'), entregues: soma(pontos, 'entregues'), no_prazo: soma(pontos, 'no_prazo'), atrasadas: soma(pontos, 'atrasadas') };
}

// recorte: { todas: true } ou { escopo }, como em listarDemandas; filtros: { status, responsavel, tipo, categoria, solicitante }
// Devolve { indicadores, quebras, serie }: indicadores e quebras do período; serie = mês a mês no ano em que ele termina
// (ou semana a semana, quando o ano só tem um mês com demandas)
async function painel(recorte, filtros, periodo, dataHoje = hoje()) {
  const extra = { responsavel: filtros.responsavel, tipo: filtros.tipo, categoria: filtros.categoria, solicitante: filtros.solicitante, aVencer: filtros.status === 'a_vencer' ? DIAS_A_VENCER : null };
  const ler = (agrupamento, de, ate) => metricas({ ...(STATUS[filtros.status] || { status: filtros.status }), agrupamento, de, ate }, { ...recorte, extra });
  const fim = periodo.ate && periodo.ate < dataHoje ? periodo.ate : dataHoje;
  const ano = fim.slice(0, 4);
  const janeiro = `${ano}-01-01`;
  const [doPeriodo, doAno] = await Promise.all([ler('anual', periodo.de || '2000-01-01', periodo.ate || dataHoje), ler('mensal', janeiro, fim)]);
  let serie = montarSerie(doAno.serie, { nome: ano, unidade: 'mes', dataHoje });
  if (!serie) {
    const dentro = periodo.de > janeiro && periodo.de < fim;
    serie = montarSerie((await ler('semanal', dentro ? periodo.de : janeiro, fim)).serie, { nome: dentro ? periodo.nome : ano, unidade: 'semana', dataHoje });
  }
  return { indicadores: doPeriodo.indicadores, serie, quebras: Object.entries(doPeriodo.quebras).map(([chave, q]) => ({ chave, ...q })).filter((q) => q.linhas.length > 1) };
}

// ---------- Gráficos ----------
// cores: { abertas, entregues, prazo: [no prazo, atrasadas, sem prazo] }, cada uma { cor, alfa, letra } (letra = número em cima da cor)

const PRAZO = [['no_prazo', 'No prazo'], ['atrasadas', 'Atrasadas'], ['sem_prazo', 'Sem prazo']];
// "Sem prazo" só entra se houver alguma
const seriesPrazo = (linhas, cores) => PRAZO.map(([campo, nome], i) => ({ campo, nome, ...cores.prazo[i] })).filter((s) => s.campo !== 'sem_prazo' || soma(linhas, 'sem_prazo'));
const itens = (linhas, series, nome) => linhas.map((l) => ({ nome: nome(l), valores: series.map((s) => l[s.campo]) }));

function tendencia(serie, cores) {
  const series = [{ campo: 'abertas', nome: 'Abertas', ...cores.abertas }, { campo: 'entregues', nome: 'Entregues', ...cores.entregues }];
  return { tipo: 'linhas', titulo: 'Tendência: abertas e entregues', series, itens: itens(serie.pontos, series, (p) => p.rotulo) };
}
function prazo(serie, cores) {
  const series = seriesPrazo(serie.pontos, cores);
  return { tipo: 'colunas', titulo: 'Entregas dentro do prazo e atrasadas', series, itens: itens(serie.pontos, series, (p) => p.rotulo) };
}
function quebra(q, cores, max = 30) {
  const series = seriesPrazo(q.linhas, cores);
  return { tipo: 'barras', titulo: q.titulo, series, itens: itens(q.linhas, series, (l) => `${corta(l.nome.replace(/^Outros .*/, 'Outros'), max)} (${l.total})`) };
}

const NOMES = { equipe: 'por equipe', solicitante: 'por equipe que pediu', pessoa: 'por atendente', categoria: 'por tipo', subcategoria: 'por categoria' };
// Duas quebras por slide, lado a lado como na tela Dashboards: [{ titulo, chaves }]
function paresDeQuebras(p) {
  const pares = [];
  for (let i = 0; i < p.quebras.length; i += 2) {
    const chaves = p.quebras.slice(i, i + 2).map((q) => q.chave);
    pares.push({ titulo: `Entregas ${chaves.map((c) => NOMES[c]).join(' e ')}`, chaves });
  }
  return pares;
}

module.exports = { painel, montarSerie, tendencia, prazo, quebra, paresDeQuebras };
