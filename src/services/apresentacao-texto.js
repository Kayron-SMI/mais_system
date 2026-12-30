// Contas de texto das Apresentações: quantas linhas um texto ocupa, o que cabe numa caixa, as páginas de uma tabela
// e os grupos da lista. Usado por apresentacoes.js (modelos importados) e apresentacao-mais.js (padrão Mais Internet).
const { EMU_PT } = require('./pptx');

const PT = EMU_PT;
const escala = (a) => Math.max(0.78, Math.min(1.3, a.L / 12192000));
// Corta em n letras, de preferência no fim de uma palavra
function corta(t, n) {
  if (t.length <= n) return t;
  const parte = t.slice(0, n - 1);
  const espaco = parte.lastIndexOf(' ');
  return `${(espaco > n - 14 && espaco > 0 ? parte.slice(0, espaco) : parte).trimEnd()}…`;
}
// Linhas que um texto ocupa numa largura (estimativa com folga: letra média = 0,53 do tamanho; fontes largas, mais)
const LETRA = 0.53;
const LINHA = 1.22; // altura da linha
function quebrar(texto, larguraPt, pt, letra = LETRA) {
  // Texto em maiúsculas é até 30% mais largo
  const maiusculas = (String(texto).match(/[A-ZÀ-Ý]/g) || []).length / Math.max(1, String(texto).length);
  const max = Math.max(4, Math.floor(larguraPt / (pt * letra * (1 + 0.3 * maiusculas))));
  const linhas = [];
  for (const par of String(texto).split('\n')) {
    let atual = '';
    for (let p of par.split(/\s+/)) {
      while (p.length > max) { if (atual) { linhas.push(atual); atual = ''; } linhas.push(p.slice(0, max)); p = p.slice(max); }
      if (atual && atual.length + 1 + p.length > max) { linhas.push(atual); atual = p; } else atual = atual ? `${atual} ${p}` : p;
    }
    linhas.push(atual);
  }
  return linhas;
}
function caber(texto, larguraPt, alturaPt, pt, { letra = LETRA, linha = LINHA } = {}) {
  const max = Math.max(1, Math.floor(alturaPt / (pt * linha)));
  const limpo = String(texto).replace(/\n{3,}/g, '\n\n');
  if (quebrar(limpo, larguraPt, pt, letra).length <= max) return limpo;
  let ini = 0;
  let fim = limpo.length;
  while (fim - ini > 1) { const m = Math.floor((ini + fim) / 2); if (quebrar(`${limpo.slice(0, m)}…`, larguraPt, pt, letra).length <= max) ini = m; else fim = m; }
  return `${limpo.slice(0, ini).trimEnd()}…`;
}

const COLUNAS = [
  ['numero', 'Nº', 0.65], ['titulo', 'Demanda', 4.2], ['solicitante', 'Solicitante', 1.75], ['atendente', 'Atendente', 1.75], ['situacao', 'Situação', 1.5], ['prazo', 'Prazo', 1.15], ['entrega', 'Entrega', 1.05],
];
// Divide as demandas de um grupo em páginas de tabela que cabem na área: { colunas, cabecalho, paginas: [{ linhas, alturas }] }
function paginar(indices, d, area, a, tirar, { colunas: lista = null, tamanho = 13, titulo = 150, letra = LETRA, linha = LINHA } = {}) {
  const k = escala(a);
  const pt = Math.max(10, tamanho * k);
  const margem = { x: Math.round(73152 * k), y: Math.round(45720 * k) };
  let cols = (lista || COLUNAS).filter(([c]) => c !== tirar);
  if (!lista && area.w < a.L * 0.6) cols = cols.filter(([c]) => !['solicitante', 'prazo'].includes(c));
  const soma = cols.reduce((s, c) => s + c[2], 0);
  const colunas = cols.map(([campo, nome, peso]) => ({ campo, nome, w: Math.floor((area.w * peso) / soma) }));
  const altura = (n) => Math.ceil(n * pt * linha * PT + 2 * margem.y);
  const linhasDe = (l) => Math.max(...colunas.map((c) => quebrar(corta(l[c.campo], c.campo === 'titulo' ? titulo : 60), (c.w - 2 * margem.x) / PT, pt, letra).length));
  const cabecalho = altura(1.15);
  const paginas = [];
  let atual = null;
  for (const i of indices) {
    const h = altura(Math.max(1.35, linhasDe(d.linhas[i])));
    if (!atual || atual.total + h > area.h) { atual = { linhas: [], alturas: [], total: cabecalho }; paginas.push(atual); }
    atual.linhas.push(i); atual.alturas.push(h); atual.total += h;
  }
  return { colunas, cabecalho, pt, margem, paginas };
}

function grupos(d, por, limite) {
  const lista = d.linhas.slice(0, limite).map((l, i) => i);
  if (por === 'nenhum') return [{ nome: '', indices: lista }];
  const m = new Map();
  for (const i of lista) { const v = d.linhas[i][por]; if (!m.has(v)) m.set(v, []); m.get(v).push(i); }
  const sem = (v) => (/^Sem /.test(v) ? 1 : 0);
  return [...m].map(([nome, indices]) => ({ nome, indices })).sort((x, y) => (por === 'situacao' ? d.linhas[x.indices[0]].etapa - d.linhas[y.indices[0]].etapa : sem(x.nome) - sem(y.nome)) || x.nome.localeCompare(y.nome, 'pt-BR'));
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
// Dias (com fração) por extenso: "7 h", "2,4 dias"
function tempo(dias) {
  if (dias === null) return '–';
  if (dias < 1) { const h = Math.max(1, Math.round(dias * 24)); return h === 24 ? '1 dia' : `${h} h`; }
  const v = dias < 10 ? Math.round(dias * 10) / 10 : Math.round(dias);
  return `${String(v).replace('.', ',')} ${v === 1 ? 'dia' : 'dias'}`;
}

module.exports = { PT, escala, corta, quebrar, caber, paginar, grupos, plural, tempo };
