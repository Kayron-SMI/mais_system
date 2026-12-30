// O que as Apresentações trazem da tela Dashboards: os mesmos indicadores, a tendência (abertas e entregues), as entregas
// dentro do prazo e atrasadas e as quebras por equipe, pessoa e tipo. As contas são as de dashboards.js (metricas), com
// os filtros da apresentação; aqui só se escolhe o período de cada gráfico e se montam as opções para pptx.js.
const { metricas } = require('./dashboards');
const { DIAS_A_VENCER } = require('./demandas');
const { corta } = require('./apresentacao-texto');
const C = require('./apresentacao-comparar');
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
// Devolve { indicadores, quebras, serie, historico }: historico = os últimos 5 anos mês a mês (apresentacao-comparar.js); indicadores e quebras do período; serie = mês a mês no ano em que ele termina
// (ou semana a semana, quando o ano só tem um mês com demandas)
async function painel(recorte, filtros, periodo, dataHoje = hoje()) {
  const extra = { responsavel: filtros.responsavel, tipo: filtros.tipo, categoria: filtros.categoria, solicitante: filtros.solicitante, aVencer: filtros.status === 'a_vencer' ? DIAS_A_VENCER : null };
  const ler = (agrupamento, de, ate, { ateDia = null, soSerie = false } = {}) => metricas({ ...(STATUS[filtros.status] || { status: filtros.status }), agrupamento, de, ate }, { ...recorte, soSerie, extra: { ...extra, ateDia } });
  const fim = periodo.ate && periodo.ate < dataHoje ? periodo.ate : dataHoje;
  const ano = fim.slice(0, 4);
  const janeiro = `${ano}-01-01`;
  const inicio = `${ano - 4}-01-01`;
  // Mês pela metade: os outros são lidos também só até o mesmo dia
  const dia = Number(fim.slice(8));
  const ateDia = dia < new Date(Date.UTC(ano, Number(fim.slice(5, 7)), 0)).getUTCDate() ? dia : null;
  const [doPeriodo, doAno, meses, cortados] = await Promise.all([ler('anual', periodo.de || '2000-01-01', periodo.ate || dataHoje), ler('mensal', janeiro, fim), ler('mensal', inicio, fim, { soSerie: true }), ateDia && ler('mensal', inicio, fim, { soSerie: true, ateDia })]);
  let serie = montarSerie(doAno.serie, { nome: ano, unidade: 'mes', dataHoje });
  if (!serie) {
    const dentro = periodo.de > janeiro && periodo.de < fim;
    serie = montarSerie((await ler('semanal', dentro ? periodo.de : janeiro, fim)).serie, { nome: dentro ? periodo.nome : ano, unidade: 'semana', dataHoje });
  }
  return { indicadores: doPeriodo.indicadores, serie, historico: C.montarHistorico(meses.serie, cortados && cortados.serie, ateDia), quebras: Object.entries(doPeriodo.quebras).map(([chave, q]) => ({ chave, ...q })).filter((q) => q.linhas.length > 1) };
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

// c = o que apresentacao-comparar.js montou: colunas com a variação embaixo, ou duas séries (o antes e o depois)
function comparativo({ grafico: g }, cores) {
  return g.series ? { ...g, series: g.series.map((nome, k) => ({ nome, ...(k ? cores.entregues : cores.abertas) })) } : { ...g };
}

const NOMES = { equipe: 'por equipe', solicitante: 'por equipe que pediu', pessoa: 'por atendente', categoria: 'por tipo', subcategoria: 'por categoria' };
const tituloQuebras = (chaves) => `Entregas ${chaves.map((c) => NOMES[c]).join(' e ')}`;
// Duas quebras por slide, lado a lado como na tela Dashboards: [[chave, chave], ...]
function paresDeQuebras(p) {
  const pares = [];
  for (let i = 0; i < p.quebras.length; i += 2) pares.push(p.quebras.slice(i, i + 2).map((q) => q.chave));
  return pares;
}

// Gráficos que um bloco do editor pode mostrar
const GRAFICOS = {
  tendencia: 'Tendência: abertas e entregues', prazo: 'Entregas no prazo e atrasadas', tipo: 'Demandas por tipo', equipesolicitante: 'Demandas por equipe que pediu', atendente: 'Demandas por atendente', situacao: 'Demandas por situação',
  'comparar:meses': 'Crescimento mês a mês', 'comparar:anos': 'Ano a ano', 'comparar:totais': 'Total por ano', 'comparar:periodos': 'Este mês e o anterior',
  ...Object.fromEntries(Object.entries(NOMES).map(([k, n]) => [`quebra:${k}`, `Entregas ${n}`])),
};
const SEM_CORES = { abertas: {}, entregues: {}, prazo: [{}, {}, {}] };
// Opções do gráfico para o desenho; null = sem dados
function graficoDoBloco(d, chave, cores = SEM_CORES) {
  const { serie, quebras } = d.painel;
  const titulo = GRAFICOS[chave];
  if (chave === 'tendencia') return serie ? { ...tendencia(serie, cores), titulo } : null;
  if (chave === 'prazo') return serie && serie.entregues ? { ...prazo(serie, cores), titulo } : null;
  if (chave.startsWith('comparar:')) { const c = C.montar(d, { modo: chave.slice(9) }); return c ? comparativo(c, cores) : null; }
  if (chave.startsWith('quebra:')) { const q = quebras.find((x) => x.chave === chave.slice(7)); return q ? { ...quebra(q, cores, 26), titulo } : null; }
  const lista = d.graficos[chave];
  return lista && lista.length ? { tipo: 'barras', titulo, itens: lista } : null;
}
// Só as primeiras max barras; o resto vira "Outros"
function juntarResto(lista, max) {
  if (lista.length <= max) return lista;
  const resto = lista.slice(max - 1);
  const outros = resto[0].valores ? { nome: `Outros (${resto.reduce((a, i) => a + i.valores.reduce((x, y) => x + y, 0), 0)})`, valores: resto[0].valores.map((_, k) => resto.reduce((a, i) => a + i.valores[k], 0)) } : { nome: 'Outros', n: soma(resto, 'n') };
  return [...lista.slice(0, max - 1), outros];
}

module.exports = { painel, montarSerie, tendencia, prazo, quebra, comparativo, tituloQuebras, paresDeQuebras, GRAFICOS, graficoDoBloco, juntarResto };
