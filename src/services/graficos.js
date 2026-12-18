// Gráficos em SVG montados no servidor (sem biblioteca externa; funciona sem internet).
// Regras (skill de visualização): linhas de 2px, marcadores de 8px com anel da cor do fundo,
// barras de no máximo 24px com ponta arredondada de 4px e base reta, 2px de espaço entre segmentos,
// grade em linha fina, cores por função (CSS: .s1/.s2 séries; .ok/.atraso/.neutro situação do prazo).
// O passar do mouse (tooltip + linha guia) fica em public/js/graficos.js, lendo data-tip de cada faixa.

const W = 720;
const H = 260;
const M = { t: 16, r: 16, b: 30, l: 40 };

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Topo "redondo" do eixo e 4 divisões inteiras
function escala(max) {
  if (max <= 4) return { topo: 4, passo: 1 };
  const bruto = max / 4;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((p) => p >= bruto && Number.isInteger(p)) || Math.ceil(bruto);
  return { topo: passo * 4, passo };
}

function moldura(rotulos, topo, passo) {
  const largura = W - M.l - M.r;
  const altura = H - M.t - M.b;
  const faixa = largura / rotulos.length;
  const y = (v) => M.t + altura - (v / topo) * altura;
  const cx = (i) => M.l + faixa * i + faixa / 2;
  let svg = '';
  for (let v = 0; v <= topo; v += passo) {
    svg += `<line class="grade" x1="${M.l}" x2="${W - M.r}" y1="${y(v)}" y2="${y(v)}"/>`;
    svg += `<text class="eixo" x="${M.l - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  }
  // Com muitos períodos, mostra um rótulo a cada N, sem encostar um no outro (cada rótulo ocupa ~48 unidades).
  // Conta a partir do último, que sempre aparece: o espaço entre os rótulos fica sempre igual.
  const maior = Math.max(1, ...rotulos.map((r) => String(r).length));
  const pular = Math.max(1, Math.ceil((maior * 7 + 12) / faixa));
  rotulos.forEach((r, i) => {
    if ((rotulos.length - 1 - i) % pular === 0) {
      svg += `<text class="eixo" x="${cx(i)}" y="${H - 10}" text-anchor="middle">${esc(r)}</text>`;
    }
  });
  return { svg, faixa, y, cx, altura };
}

function faixasHover(rotulos, faixa, cx, tips) {
  return rotulos.map((r, i) => `<rect class="faixa-hover" x="${M.l + faixa * i}" y="${M.t}" width="${faixa}" height="${H - M.t - M.b}" data-x="${cx(i)}" data-tip="${esc(tips[i])}"/>`).join('');
}

function abrir(titulo) {
  return `<svg class="grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titulo)}"><line class="guia" x1="0" x2="0" y1="${M.t}" y2="${H - M.b}" hidden/>`;
}

// Linhas (tendência): series = [{ chave, nome, classe }]. opcoes: topo/passo (eixo fixo, ex.: notas de 0 a 5),
// formato(valor) para o texto da dica e dica(d) para o título dela. Valor null não é desenhado (a linha se interrompe).
function linhas(dados, series, titulo, opcoes = {}) {
  const max = Math.max(0, ...dados.flatMap((d) => series.map((s) => d[s.chave] || 0)));
  const { topo, passo } = opcoes.topo ? { topo: opcoes.topo, passo: opcoes.passo || escala(opcoes.topo).passo } : escala(max);
  const formato = opcoes.formato || ((v) => v);
  const rotulos = dados.map((d) => d.rotulo);
  const f = moldura(rotulos, topo, passo);
  let svg = abrir(titulo) + f.svg;
  for (const s of series) {
    // Trechos contínuos (sem null): cada um vira uma linha
    let trecho = [];
    const fechar = () => { if (trecho.length > 1) svg += `<polyline class="linha ${s.classe}" points="${trecho.join(' ')}"/>`; trecho = []; };
    dados.forEach((d, i) => {
      if (d[s.chave] === null || d[s.chave] === undefined) return fechar();
      trecho.push(`${f.cx(i).toFixed(1)},${f.y(d[s.chave]).toFixed(1)}`);
    });
    fechar();
    dados.forEach((d, i) => {
      if (d[s.chave] === null || d[s.chave] === undefined) return;
      svg += `<circle class="ponto ${s.classe}" cx="${f.cx(i).toFixed(1)}" cy="${f.y(d[s.chave]).toFixed(1)}" r="4"/>`;
    });
  }
  const tips = dados.map((d) => `${opcoes.dica ? opcoes.dica(d) : d.rotulo}|${series.map((s) => `${s.classe}:${s.nome}: ${d[s.chave] === null || d[s.chave] === undefined ? 'sem dado' : formato(d[s.chave])}`).join('|')}`);
  return `${svg}${faixasHover(rotulos, f.faixa, f.cx, tips)}</svg>`;
}

// Retângulo com os cantos de cima arredondados (ponta da barra) e base reta
function barraTopo(x, y, w, h, r = 4) {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

// Colunas empilhadas: series de baixo para cima
function colunas(dados, series, titulo, unidade = 'entregue(s)') {
  const totais = dados.map((d) => series.reduce((a, s) => a + d[s.chave], 0));
  const { topo, passo } = escala(Math.max(0, ...totais));
  const rotulos = dados.map((d) => d.rotulo);
  const f = moldura(rotulos, topo, passo);
  const largura = Math.min(24, f.faixa * 0.6);
  let svg = abrir(titulo) + f.svg;
  dados.forEach((d, i) => {
    const x = f.cx(i) - largura / 2;
    let base = f.y(0);
    const visiveis = series.filter((s) => d[s.chave] > 0);
    visiveis.forEach((s, j) => {
      const h = (d[s.chave] / topo) * f.altura;
      const gap = j > 0 ? 2 : 0; // espaço da cor do fundo entre segmentos
      const top = base - h;
      const hh = Math.max(h - gap, 1);
      svg += j === visiveis.length - 1
        ? `<path class="barra ${s.classe}" d="${barraTopo(x, top, largura, hh)}"/>`
        : `<rect class="barra ${s.classe}" x="${x}" y="${top}" width="${largura}" height="${hh}"/>`;
      base = top;
    });
  });
  const tips = dados.map((d, i) => `${d.rotulo} · ${totais[i]} ${unidade}|${series.map((s) => `${s.classe}:${s.nome}: ${d[s.chave]}`).join('|')}`);
  return `${svg}${faixasHover(rotulos, f.faixa, f.cx, tips)}</svg>`;
}

module.exports = { linhas, colunas, escala };
