// O que o editor de apresentações guarda: a lista de slides (itens). Cada item diz o tipo e as escolhas da pessoa; os
// números, gráficos e demandas vêm sempre dos dados da apresentação, na hora de desenhar (apresentacao-mais.js).
// item = { id, tipo, parte, titulo, oculto, ...campos do tipo }. titulo vazio = título automático, feito com os dados.
// Slides de blocos: um layout (LAYOUTS) e, em cada espaço, um texto, uma foto, um número, um gráfico ou uma lista.
const crypto = require('crypto');
const { GRAFICOS, graficoDoBloco } = require('./apresentacao-painel');
const C = require('./apresentacao-comparar');
const { tempo } = require('./apresentacao-texto');

const LIMITES = { slides: 150, titulo: 140, parte: 60, sub: 90, tituloBloco: 80, texto: 1200, legenda: 120, passoTitulo: 60, passoDetalhe: 180, escolhidas: 30, trocas: 300 };

const TIPOS = {
  capa: { nome: 'Capa', icone: 'slideshow' },
  fixo: { nome: 'Slide da empresa', icone: 'lock' },
  pauta: { nome: 'Pauta', icone: 'format_list_numbered' },
  secao: { nome: 'Abertura de parte', icone: 'bookmark' },
  tendencia: { nome: 'Tendência no ano', icone: 'monitoring' },
  comparativo: { nome: 'Comparativo', icone: 'compare_arrows' },
  prazo: { nome: 'Entregas no prazo, mês a mês', icone: 'event_available' },
  tipos: { nome: 'Por tipo de solicitação', icone: 'bar_chart' },
  barras: { nome: 'Gráfico de barras', icone: 'bar_chart' },
  pendentes: { nome: 'Pendentes', icone: 'pending_actions' },
  entregas: { nome: 'Indicadores das entregas', icone: 'task_alt' },
  quebras: { nome: 'Entregas por grupo', icone: 'bar_chart' },
  lista: { nome: 'Lista das demandas', icone: 'table_rows' },
  ficha: { nome: 'Demanda em detalhe', icone: 'description' },
  proximos: { nome: 'Próximos passos', icone: 'flag' },
  blocos: { nome: 'Slide livre', icone: 'dashboard' },
  fim: { nome: 'Encerramento', icone: 'waving_hand' },
};
const CAMPOS_BARRAS = ['equipesolicitante', 'atendente', 'situacao'];
const QUEBRAS = ['equipe', 'solicitante', 'pessoa', 'categoria', 'subcategoria'];
const POR = ['situacao', 'atendente', 'tipo', 'solicitante', 'equipe', 'nenhum'];

// Espaços de cada layout, em pixels, a partir do canto da área livre (1664 x 546), com 24 entre eles
const M = 820; const T = 538; const G = 1096; const P = 544; const H = 261; const A = 546;
const LAYOUTS = {
  um: { nome: 'Um', caixas: [[0, 0, 1664, A]] },
  dois: { nome: 'Dois', caixas: [[0, 0, M, A], [M + 24, 0, M, A]] },
  tres: { nome: 'Três', caixas: [0, 1, 2].map((i) => [i * (T + 25), 0, T, A]) },
  quatro: { nome: 'Quatro', caixas: [0, 1, 2, 3].map((i) => [(i % 2) * (M + 24), i > 1 ? H + 24 : 0, M, H]) },
  maior: { nome: 'Maior e menor', caixas: [[0, 0, G, A], [G + 24, 0, P, A]] },
  menor: { nome: 'Menor e maior', caixas: [[0, 0, P, A], [P + 24, 0, G, A]] },
  maiordois: { nome: 'Maior e dois', caixas: [[0, 0, G, A], [G + 24, 0, P, H], [G + 24, H + 24, P, H]] },
  seis: { nome: 'Seis', caixas: [0, 1, 2, 3, 4, 5].map((i) => [(i % 3) * (T + 25), i > 2 ? H + 24 : 0, T, H]) },
};

const v = (n) => (n === null || n === undefined ? '–' : String(n));
const noPeriodo = (d) => d.periodo.charAt(0).toUpperCase() + d.periodo.slice(1);
const hoje = (d) => `em ${d.data}`;
// Números que um bloco pode mostrar: os da tela Dashboards e os das demandas do filtro
const NUMEROS = {
  abertas: { nome: 'Abertas no período', ver: (d) => ({ valor: v(d.painel.indicadores.abertas), legenda: 'Abertas', sub: noPeriodo(d) }) },
  entregues: { nome: 'Entregues no período', ver: (d) => ({ valor: v(d.painel.indicadores.entregues), legenda: 'Entregues', sub: noPeriodo(d) }) },
  pct_no_prazo: { nome: 'Entregas no prazo (%)', ver: ({ painel: { indicadores: k }, periodo }) => ({ valor: k.pct_no_prazo === null ? '–' : `${k.pct_no_prazo}%`, legenda: 'Entregues no prazo', sub: k.no_prazo + k.atrasadas ? `${k.no_prazo} de ${k.no_prazo + k.atrasadas} com prazo` : noPeriodo({ periodo }) }) },
  no_prazo: { nome: 'Entregues no prazo', ver: (d) => ({ valor: v(d.painel.indicadores.no_prazo), legenda: 'Entregues no prazo', sub: noPeriodo(d) }) },
  atrasadas: { nome: 'Entregues com atraso', ver: (d) => ({ valor: v(d.painel.indicadores.atrasadas), legenda: 'Entregues com atraso', sub: noPeriodo(d) }) },
  tempo_medio: { nome: 'Tempo médio de entrega', ver: (d) => ({ valor: tempo(d.painel.indicadores.tempo_medio), legenda: 'Tempo médio de entrega', sub: 'da abertura à conclusão' }) },
  emaberto: { nome: 'Em aberto agora', ver: (d) => ({ valor: v(d.pendentes.resumo.emaberto), legenda: 'Em aberto', sub: hoje(d) }) },
  vencidas: { nome: 'Vencidas', ver: (d) => ({ valor: v(d.pendentes.resumo.vencidas), legenda: 'Com o prazo vencido', sub: hoje(d) }) },
  avencer: { nome: 'A vencer', ver: (d) => ({ valor: v(d.pendentes.extras.avencer), legenda: `Vencem em até ${d.pendentes.extras.dias} dias`, sub: hoje(d) }) },
  sematendente: { nome: 'Sem atendente', ver: (d) => ({ valor: v(d.pendentes.extras.semAtendente), legenda: 'Em aberto sem atendente', sub: hoje(d) }) },
  total: { nome: 'Demandas do filtro', ver: (d) => ({ valor: v(d.resumo.total), legenda: d.contagem, sub: noPeriodo(d) }) },
  encerradas: { nome: 'Encerradas, entre as do filtro', ver: (d) => ({ valor: v(d.resumo.encerradas), legenda: 'Encerradas', sub: `de ${d.resumo.total} do período` }) },
};

const filtrar = (d, nome, f, total) => { const linhas = d.linhas.filter(f); return { nome, linhas, total: total === undefined ? linhas.length : total }; };
// Demandas que um bloco pode listar. ver() devolve { nome, linhas, total }
const LISTAS = {
  pendentes: { nome: 'Em aberto', ver: ({ pendentes: p }) => filtrar(p, 'Em aberto', (l) => !l.encerrada, p.resumo.emaberto) },
  vencidas: { nome: 'Vencidas', ver: ({ pendentes: p }) => filtrar(p, 'Vencidas', (l) => l.entrega === 'Vencida', p.resumo.vencidas) },
  periodo: { nome: 'Todas do filtro', ver: (d) => filtrar(d, 'Demandas', () => true, d.resumo.total) },
  encerradas: { nome: 'Encerradas do filtro', ver: (d) => filtrar(d, 'Encerradas', (l) => l.encerrada, d.resumo.encerradas) },
  escolhidas: { nome: 'As que eu escolher', ver: (d, b) => { const todas = new Map([...d.pendentes.linhas, ...d.linhas].map((l) => [l.id, l])); const linhas = b.demandas.map((id) => todas.get(id)).filter(Boolean); return { nome: 'Demandas', linhas, total: linhas.length }; } },
};

const BLOCOS = { texto: 'Texto', foto: 'Foto', numero: 'Número', grafico: 'Gráfico', lista: 'Lista de demandas', vazio: 'Vazio' };
function temConteudo(b, d, fotos = () => null) {
  if (b.tipo === 'texto') return !!(b.titulo || b.texto);
  if (b.tipo === 'foto') return !!b.foto && !!fotos(b.foto);
  if (b.tipo === 'grafico') return !!graficoDoBloco(d, b.grafico);
  if (b.tipo === 'lista') return LISTAS[b.lista].ver(d, b).linhas.length > 0;
  return b.tipo === 'numero';
}
function tituloBlocos({ blocos }) {
  const so = (...t) => blocos.every((b) => t.includes(b.tipo));
  if (so('foto', 'vazio')) return blocos.length > 1 ? 'Registros do período' : 'Registro do período';
  if (so('numero', 'vazio')) return 'Números em destaque';
  if (blocos.length === 1 && blocos[0].tipo === 'grafico') return GRAFICOS[blocos[0].grafico];
  if (blocos.length === 1 && blocos[0].tipo === 'lista') return 'Demandas';
  return 'Título do slide';
}

// ---------- Validação ----------

const tem = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const linha = (t, max) => (typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const varias = (t, max) => (typeof t === 'string' ? t.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : '');
const id = (n) => (Number.isInteger(n) && n > 0 ? n : null);
const indice = (n) => (Number.isInteger(n) && n >= 0 && n < 1000 ? n : -1);
// Textos dos dados trocados pela pessoa (apresentacao-trocas.js)
const normalizarTrocas = (l) => (Array.isArray(l) ? l : []).slice(0, LIMITES.trocas).map((t) => (t && typeof t.de === 'string' && typeof t.onde === 'string' ? { pg: indice(t.pg), onde: t.onde.slice(0, 200), n: indice(t.n), de: t.de.slice(0, LIMITES.texto), para: varias(t.para, LIMITES.texto) } : null))
  .filter((t) => t && t.pg >= 0 && t.n >= 0 && t.para && t.para !== t.de);

function normalizarBloco(b) {
  const o = b && typeof b === 'object' ? b : {};
  switch (o.tipo) {
    case 'texto': return { tipo: 'texto', titulo: linha(o.titulo, LIMITES.tituloBloco), texto: varias(o.texto, LIMITES.texto), destaque: !!o.destaque };
    case 'foto': return { tipo: 'foto', foto: id(o.foto), modo: o.modo === 'inteira' ? 'inteira' : 'preencher', foco: ['inicio', 'fim'].includes(o.foco) ? o.foco : 'centro', legenda: linha(o.legenda, LIMITES.legenda) };
    case 'numero': return { tipo: 'numero', numero: tem(NUMEROS, o.numero) ? o.numero : 'entregues', legenda: linha(o.legenda, LIMITES.tituloBloco), destaque: !!o.destaque };
    case 'grafico': return { tipo: 'grafico', grafico: tem(GRAFICOS, o.grafico) ? o.grafico : 'tendencia' };
    case 'lista': return { tipo: 'lista', lista: tem(LISTAS, o.lista) ? o.lista : 'pendentes', titulo: linha(o.titulo, LIMITES.tituloBloco), demandas: (Array.isArray(o.demandas) ? o.demandas : []).map(id).filter(Boolean).slice(0, LIMITES.escolhidas) };
    default: return { tipo: 'vazio' };
  }
}

// Um item do jeito que o sistema aceita (o que vier a mais ou errado sai); null = tipo que não existe
function normalizar(i) {
  if (!i || typeof i !== 'object' || !tem(TIPOS, i.tipo)) return null;
  const item = { id: /^[a-z0-9]{4,16}$/.test(i.id || '') ? i.id : crypto.randomBytes(5).toString('hex'), tipo: i.tipo, parte: linha(i.parte, LIMITES.parte), titulo: linha(i.titulo, LIMITES.titulo), oculto: !!i.oculto };
  const trocas = i.tipo === 'fixo' ? [] : normalizarTrocas(i.trocas);
  if (trocas.length) item.trocas = trocas;
  const passo = (p) => ({ titulo: linha(p && p.titulo, LIMITES.passoTitulo), detalhe: linha(p && p.detalhe, LIMITES.passoDetalhe) });
  switch (i.tipo) {
    case 'capa': case 'fim': return { ...item, parte: '', sub: linha(i.sub, LIMITES.sub) };
    case 'secao': return { ...item, sub: linha(i.sub, LIMITES.sub) };
    case 'fixo': return { ...item, parte: '', titulo: '', n: i.n === 1 ? 1 : 0 };
    case 'pauta': return { ...item, parte: '' };
    case 'comparativo': return { ...item, ...C.normalizar(i) };
    case 'barras': return { ...item, campo: CAMPOS_BARRAS.includes(i.campo) ? i.campo : 'situacao' };
    case 'quebras': { const c = [...new Set(Array.isArray(i.chaves) ? i.chaves : [])].filter((k) => QUEBRAS.includes(k)).slice(0, 2); return { ...item, chaves: c.length ? c : ['categoria'] }; }
    case 'lista': return { ...item, por: POR.includes(i.por) ? i.por : 'situacao', grupo: linha(i.grupo, 200) };
    case 'ficha': return { ...item, demanda: id(i.demanda) };
    case 'proximos': return { ...item, passos: (Array.isArray(i.passos) ? i.passos : []).map(passo).filter((p) => p.titulo || p.detalhe).slice(0, 4) };
    case 'blocos': {
      const layout = tem(LAYOUTS, i.layout) ? i.layout : 'um';
      const blocos = Array.isArray(i.blocos) ? i.blocos : [];
      return { ...item, layout, blocos: LAYOUTS[layout].caixas.map((_, n) => normalizarBloco(blocos[n])) };
    }
    default: return item;
  }
}
// A lista inteira, sem identificador repetido
function normalizarLista(lista) {
  const vistos = new Set();
  return (Array.isArray(lista) ? lista : []).slice(0, LIMITES.slides).map(normalizar).filter(Boolean).map((i) => {
    const unico = vistos.has(i.id) ? { ...i, id: crypto.randomBytes(5).toString('hex') } : i;
    vistos.add(unico.id);
    return unico;
  });
}
const fotosDe = (itens) => new Set(itens.flatMap((i) => (i.tipo === 'blocos' ? i.blocos.map((b) => b.foto).filter(Boolean) : [])));

// ---------- Modelos de slide (a galeria do botão Adicionar slide) ----------

// Próximos passos sugeridos: o que está vencido, a vencer ou sem atendente
function sugerirPassos({ pendentes: p }) {
  const { vencidas } = p.resumo;
  const { avencer, semAtendente, dias } = p.extras;
  const n = (q, um, varios) => `${q} ${q === 1 ? um : varios}`;
  const passos = [];
  if (vencidas) passos.push({ titulo: 'Zerar os atrasos', detalhe: `Tratar ${n(vencidas, 'demanda vencida', 'demandas vencidas')}${avencer ? ` e ${avencer} que ${n(avencer, 'vence', 'vencem').split(' ')[1]} em até ${dias} dias` : ''}` });
  else if (avencer) passos.push({ titulo: 'Cumprir os próximos prazos', detalhe: `${n(avencer, 'demanda vence', 'demandas vencem')} em até ${dias} dias` });
  if (semAtendente) passos.push({ titulo: 'Definir os responsáveis', detalhe: `${n(semAtendente, 'demanda', 'demandas')} em aberto sem atendente` });
  while (passos.length < 2) passos.push({ titulo: `Passo ${passos.length + 1}`, detalhe: 'O que vai ser feito e quem cuida' });
  return passos;
}

const foto = { tipo: 'foto' };
const texto = (titulo = '', t = '', destaque = false) => ({ tipo: 'texto', titulo, texto: t, destaque });
const numero = (n, destaque = false) => ({ tipo: 'numero', numero: n, destaque });
const slide = (nome, layout, blocos, extra) => ({ nome, item: { tipo: 'blocos', layout, blocos, ...extra } });
function modelos(d) {
  const quebras = d.painel.quebras.map((q) => q.chave);
  const primeira = d.linhas[0] || d.pendentes.linhas[0];
  const grupos = [
    { nome: 'Fotos', modelos: [
      slide('Uma foto', 'um', [foto]), slide('Duas fotos', 'dois', [foto, foto]), slide('Três fotos', 'tres', [foto, foto, foto]), slide('Quatro fotos', 'quatro', [foto, foto, foto, foto]),
      slide('Uma maior e duas menores', 'maiordois', [foto, foto, foto]), slide('Seis fotos', 'seis', Array(6).fill(foto)),
      slide('Foto e texto', 'maior', [foto, texto('O que foi feito', 'Conte aqui o que a foto mostra.')], { titulo: 'O que foi feito' }), slide('Foto e números', 'maiordois', [foto, numero('entregues'), numero('pct_no_prazo', true)], { titulo: 'O resultado em campo' }),
    ] },
    { nome: 'Textos', modelos: [
      { nome: 'Próximos passos', item: { tipo: 'proximos', passos: sugerirPassos(d) } },
      slide('Um texto', 'um', [texto('Assunto', 'Escreva o texto aqui.\n- Comece a linha com um traço para fazer uma lista')]), slide('Dois textos', 'dois', [texto('Antes', 'Como era.'), texto('Depois', 'Como ficou.', true)], { titulo: 'O que mudou' }),
      slide('Três cartões', 'tres', [texto('Primeiro', 'Detalhe.'), texto('Segundo', 'Detalhe.'), texto('Terceiro', 'Detalhe.', true)], { titulo: 'Três pontos para lembrar' }),
      { nome: 'Abertura de parte', item: { tipo: 'secao', titulo: 'Nome da parte' } },
    ] },
    { nome: 'Dados', modelos: [
      slide('Quatro números', 'quatro', [numero('entregues'), numero('pct_no_prazo'), numero('tempo_medio'), numero('emaberto', true)]),
      slide('Gráfico e texto', 'maior', [{ tipo: 'grafico', grafico: 'tendencia' }, texto('O que o gráfico mostra', 'Escreva a sua leitura dos números.')], { titulo: 'Leitura dos números' }),
      slide('Gráfico e números', 'maiordois', [{ tipo: 'grafico', grafico: 'tipo' }, numero('abertas'), numero('entregues', true)], { titulo: 'O período em números' }),
      slide('Dois gráficos', 'dois', [{ tipo: 'grafico', grafico: 'situacao' }, { tipo: 'grafico', grafico: 'atendente' }], { titulo: 'Como as demandas estão' }),
      slide('Demandas escolhidas', 'um', [{ tipo: 'lista', lista: 'escolhidas', titulo: 'Destaques', demandas: d.linhas.slice(0, 5).map((l) => l.id) }], { titulo: 'Destaques do período' }),
      { nome: 'Crescimento mês a mês', item: { tipo: 'comparativo', modo: 'meses' } }, { nome: 'Ano a ano', item: { tipo: 'comparativo', modo: 'anos' } }, { nome: 'Total por ano', item: { tipo: 'comparativo', modo: 'totais' } }, { nome: 'Comparar dois períodos', item: { tipo: 'comparativo', modo: 'periodos' } },
      { nome: 'Indicadores das entregas', item: { tipo: 'entregas' } }, { nome: 'Tendência no ano', item: { tipo: 'tendencia' } }, { nome: 'Entregas no prazo, mês a mês', item: { tipo: 'prazo' } },
      ...(quebras.length ? [{ nome: 'Entregas por grupo', item: { tipo: 'quebras', chaves: quebras.slice(0, 2) } }] : []),
      { nome: 'Por tipo de solicitação', item: { tipo: 'tipos' } }, { nome: 'Por equipe que pediu', item: { tipo: 'barras', campo: 'equipesolicitante' } }, { nome: 'Por atendente', item: { tipo: 'barras', campo: 'atendente' } }, { nome: 'Por situação', item: { tipo: 'barras', campo: 'situacao' } },
      { nome: 'Pendentes', item: { tipo: 'pendentes' } }, { nome: 'Lista das demandas', item: { tipo: 'lista', por: 'situacao' } }, ...(primeira ? [{ nome: 'Demanda em detalhe', item: { tipo: 'ficha', demanda: primeira.id } }] : []),
    ] },
    { nome: 'Da empresa', modelos: [
      { nome: 'Capa', item: { tipo: 'capa' } }, { nome: 'Missão, visão e valores', item: { tipo: 'fixo', n: 0 } }, { nome: 'Nossas 4 chaves', item: { tipo: 'fixo', n: 1 } }, { nome: 'Pauta', item: { tipo: 'pauta' } }, { nome: 'Encerramento', item: { tipo: 'fim' } },
    ] },
  ];
  return grupos.map((g) => ({ ...g, modelos: g.modelos.map((m) => ({ nome: m.nome, item: normalizar(m.item) })) }));
}

module.exports = { LIMITES, TIPOS, CAMPOS_BARRAS, QUEBRAS, POR, LAYOUTS, NUMEROS, LISTAS, BLOCOS, temConteudo, tituloBlocos, normalizar, normalizarLista, fotosDe, modelos };
