// Textos dos slides que a pessoa mudou clicando em cima, no editor. Títulos, partes e textos dos blocos são campos do
// item; todo o resto (números, legendas, células, nomes nos gráficos, fonte) vem dos dados e fica em item.trocas:
// { pg, onde, n, de, para } = na página pg, o n-ésimo texto "de" do lugar "onde" aparece como "para".
// A troca só vale enquanto o texto original for o mesmo: se os dados mudarem, o valor novo aparece no lugar dela.
// comTrocas() embrulha as formas (X) e o pincel (p) do desenhista: vale igual para o .pptx e para a tela.
const { PT, corta, quebrar, caber } = require('./apresentacao-texto');

const LINHA = 1.34;
const medida = (r) => (r.b ? 0.57 : 0.5);

function comTrocas(X) {
  let trocas = [];
  let vezes = new Map();
  // Texto dos dados -> { t, ed, trocado }; ed (só no editor) diz à tela o que está sendo editado
  function ler(texto, onde) {
    const de = String(texto);
    if (!de.trim()) return { t: de };
    const lugar = String(onde).slice(0, 200);
    const chave = `${lugar}\n${de}`;
    const n = vezes.get(chave) || 0;
    vezes.set(chave, n + 1);
    const q = trocas.find((x) => x.de === de && x.onde === lugar && x.n === n);
    return { t: q ? q.para + (/\s$/.test(de) ? ' ' : '') : de, trocado: !!q, ed: X.edita ? { k: 'dado', onde: lugar, n, de } : null };
  }

  // O texto novo diminui até caber na caixa; no fim, é cortado
  function acomodar(r, pars, { margem = 0, margemY = margem }) {
    const w = (r.w - 2 * margem) / PT;
    const h = (r.h - 2 * margemY) / PT;
    const altura = (q) => {
      const maior = Math.max(0, ...q.runs.map((x) => x.pt));
      return quebrar(q.runs.map((x) => x.t).join(''), w, maior, medida(q.runs[0] || {})).length * maior * LINHA + (q.depois || 0);
    };
    const cabe = () => pars.reduce((a, q) => a + altura(q), 0) <= h + 2
      && pars.every((q) => q.runs.every((x) => !x.trocado || Math.max(...x.t.split(/\s+/).map((p) => p.length)) * x.pt * medida(x) <= w));
    const meus = pars.flatMap((q) => q.runs).filter((x) => x.trocado);
    while (!cabe() && meus.some((x) => x.pt > 10)) meus.forEach((x) => { if (x.pt > 10) x.pt -= 1; });
    if (cabe()) return;
    const outros = pars.filter((q) => !q.runs.some((x) => x.trocado)).reduce((a, q) => a + altura(q), 0);
    meus.forEach((x) => { x.t = caber(x.t, w, Math.max(x.pt * LINHA, (h - outros) / meus.length), x.pt, { letra: medida(x), linha: LINHA }); });
  }

  const formas = {
    ...X,
    caixa(r, pars, op = {}) {
      const novos = pars.map((q) => ({ ...q, runs: q.runs.map((x) => (x.ed || x.fixo ? { ...x } : { ...x, ...ler(x.t, op.nome || '') })) }));
      if (novos.some((q) => q.runs.some((x) => x.trocado))) acomodar(r, novos, op);
      return X.caixa(r, novos, op);
    },
    tabela(r, t) {
      const celula = (c, i, k) => {
        const n = ler(c.t, `${t.linhas[i][0].t} ${t.colunas[k].nome}`);
        if (n.trocado) n.t = caber(n.t, (t.colunas[k].w - 2 * t.margem.x) / PT, Math.max(t.pt * LINHA, (t.alturas[i] - 2 * t.margem.y) / PT), t.pt, { letra: medida(c), linha: LINHA });
        return { ...c, ...n };
      };
      return X.tabela(r, { ...t, colunas: t.colunas.map((c) => { const n = ler(c.nome, 'Coluna'); return { ...c, nome: n.t, ed: n.ed }; }), linhas: t.linhas.map((l, i) => l.map((c, k) => celula(c, i, k))) });
    },
    reservado(ph, nome, linhas, extra = {}) {
      if (extra.ed || extra.campo || linhas.length !== 1) return X.reservado(ph, nome, linhas, extra);
      const n = ler(linhas[0], nome);
      return X.reservado(ph, nome, [corta(n.t, 84)], { ...extra, ed: n.ed });
    },
  };
  // O pincel do slide s: também troca o título e os nomes dos gráficos
  function pincel(p, s) {
    trocas = s.trocas || [];
    vezes = new Map();
    return {
      ...p,
      grafico(r, o, ...resto) {
        if (o.semTitulo) return p.grafico(r, o, ...resto);
        const t = ler(o.titulo, 'Gráfico');
        return p.grafico(r, { ...o, titulo: t.t, ed: t.ed, itens: o.itens.map((i) => { const n = ler(i.nome, `Gráfico ${o.titulo}`); return { ...i, nome: corta(n.t, 40), ed: n.ed }; }) }, ...resto);
      },
    };
  }
  return { formas, pincel };
}

module.exports = { comTrocas };
