// Os slides das Apresentações na tela (editor e link público): o mesmo desenho do .pptx (apresentacao-mais.js), com as
// formas em HTML e os gráficos em SVG. Medidas em pixels de 1920 x 1080, multiplicadas por --u (public/css/slides.css),
// que acompanha a largura do slide: a miniatura, o editor e a tela cheia mostram exatamente a mesma coisa.
// Cada forma recebe a classe do efeito e a ordem (--o); quem anima é o CSS.
const { desenhista, transicao } = require('./apresentacao-mais');
const { RECT, FIXOS, PX } = require('./apresentacao-padrao');
const { escala } = require('./graficos');

const TEMA = { tx1: '#FFFFFF', tx2: '#DEE1E6', bg1: '#111C3A', bg2: '#13213A', accent1: '#F2C230', accent2: '#BFD3E6', accent3: '#3D5A80', accent4: '#1B2A52', accent5: '#1F7A3D', accent6: '#B42318' };
const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); // eslint-disable-line no-control-regex
const N = (v) => Math.round(v * 100) / 100;
const u = (px) => `calc(var(--u)*${N(px)})`;
const PT = 2; // 1 pt = 2 px no slide de 1920

// "accent1:65" = a mesma cor com 65% do brilho (como o lumMod do PowerPoint); alfa em %
function cor(nome, alfa) {
  const [n, brilho] = nome.split(':');
  let c = [1, 3, 5].map((i) => parseInt(TEMA[n].slice(i, i + 2), 16));
  if (brilho) {
    const [max, min] = [Math.max(...c), Math.min(...c)];
    const l = (max + min) / 2;
    const sat = (x) => (x > 127.5 ? 255 - x : x);
    const novo = (l * brilho) / 100;
    c = c.map((x) => Math.max(0, Math.min(255, novo + ((x - l) * sat(novo)) / sat(l || 1))));
  }
  return alfa ? `rgba(${c.map(Math.round).join(',')},${N(alfa / 100)})` : `#${c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
}
const lugar = (r, base = { x: 0, y: 0 }) => `left:${u((r.x - base.x) / PX)};top:${u((r.y - base.y) / PX)};width:${u(r.w / PX)};height:${u(r.h / PX)}`;
const ANCORA = { t: 'flex-start', ctr: 'center', b: 'flex-end' };
const ALINHAR = { l: 'left', r: 'right', ctr: 'center' };

// ---------- Formas (as mesmas funções de pptx.js, em HTML) ----------

// No editor, todo texto que dá para mudar clicando leva data-ed; fantasma = campo vazio, que não sai na apresentação
const marca = ({ ed, fantasma }) => (ed ? ` data-ed="${esc(JSON.stringify(ed))}"${fantasma ? ' data-fantasma' : ''}` : '');
const trecho = (r) => `<span${marca(r)} style="font-size:${u(r.pt * PT)};color:${cor(r.cor || 'tx1', r.suave ? 70 : 0)}${r.b ? ';font-weight:700' : ''}">${esc(r.t)}</span>`;
function caixa(r, pars, { margem = 0, margemY = margem, ancora = 't', alinhar = 'l', fundo = null, alfa = 0, borda = null, raio = 0 } = {}) {
  return `<div class="s-cx" style="${lugar(r)};justify-content:${ANCORA[ancora]};text-align:${ALINHAR[alinhar]}${margem || margemY ? `;padding:${u(margemY / PX)} ${u(margem / PX)}` : ''}${fundo ? `;background:${cor(fundo, alfa)}` : ''}${borda ? `;border:${u(borda.w / PX)} solid ${cor(borda.cor)}` : ''}${raio ? `;border-radius:${u(raio / PX)}` : ''}">`
    + pars.map((q) => `<p${q.depois ? ` style="margin-bottom:${u(q.depois * PT)}"` : ''}>${q.runs.map(trecho).join('') || '&nbsp;'}</p>`).join('') + '</div>';
}
const grupo = (r, nome, html) => `<div class="s-grupo" style="${lugar(r)}"><div class="s-base" style="left:${u(-r.x / PX)};top:${u(-r.y / PX)}">${html}</div></div>`;
function tabela(r, { colunas, linhas, alturas, cabecalho, pt, margem }) {
  const total = colunas.reduce((a, c) => a + c.w, 0);
  const espaco = `padding:${u(margem.y / PX)} ${u(margem.x / PX)}`;
  const tinta = (c) => `color:${cor(c.cor || 'bg2', c.suave ? 70 : 0)}${c.b ? ';font-weight:700' : ''}`;
  return `<table class="s-tabela" style="left:${u(r.x / PX)};top:${u(r.y / PX)};width:${u(total / PX)};font-size:${u(pt * PT)}"><colgroup>${colunas.map((c) => `<col style="width:${N((c.w / total) * 100)}%">`).join('')}</colgroup>`
    + `<thead><tr style="height:${u(cabecalho / PX)}">${colunas.map((c) => `<th scope="col" style="${espaco};${tinta({ b: true, suave: true })}"><span${marca(c)}>${esc(c.nome)}</span></th>`).join('')}</tr></thead>`
    + `<tbody>${linhas.map((l, i) => `<tr style="height:${u(alturas[i] / PX)}">${l.map((c) => `<td style="${espaco};${tinta(c)}"><span${marca(c)}>${esc(c.t)}</span></td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
const CLASSE = { 'body:10': 'etiqueta', 'body:11': 'fonte', 'title:0': 'titulo', 'ctrTitle:0': 'abertura', 'subTitle:1': 'sub', 'sldNum:4': 'numero' };
// Espaços reservados do layout: a posição vem do mesmo lugar que a do .pptx (RECT)
function reservados(tipo, numero) {
  const pre = tipo === 'capa' ? 'capa' : ['fim', 'secao'].includes(tipo) ? 'fim' : '';
  const onde = { etiqueta: pre ? RECT[`${pre}Etiqueta`] : RECT.etiqueta, abertura: RECT[`${pre}Titulo`], sub: RECT[`${pre}Sub`], titulo: RECT.titulo, fonte: RECT.fonte, numero: RECT.numero };
  return {
    traco: `<i class="s-traco" style="${lugar(pre ? RECT[`${pre}Traco`] : RECT.traco)}"></i>`,
    reservado(ph, nome, linhas, { sz = null, campo = null, ed = null, fantasma = false } = {}) {
      const classe = CLASSE[`${ph.tipo}:${ph.idx}`];
      const no = ['titulo', 'abertura'].includes(classe) ? 'h2' : 'div';
      return `<${no} class="s-${classe}" style="${lugar(onde[classe])}${sz ? `;font-size:${u(sz * PT)}` : ''}"><span${marca({ ed, fantasma })}>${campo ? numero || '' : linhas.map(esc).join('<br>')}</span></${no}>`;
    },
  };
}

// ---------- Gráficos em SVG ----------

const larg = (t, tam, b) => String(t).length * tam * (b ? 0.56 : 0.51); // largura estimada de um texto
const cabe = (t, tam, max) => { const n = Math.floor(max / (tam * 0.51)); return t.length <= n ? t : `${t.slice(0, Math.max(1, n - 1)).trimEnd()}…`; };
const txt = (x, y, t, { tam, c, b, a = 'start', alfa = 0, extra = '' }) => `<text x="${N(x)}" y="${N(y)}" font-size="${N(tam)}" fill="${cor(c, alfa)}" text-anchor="${a}"${b ? ' font-weight="700"' : ''}${extra}>${esc(t)}</text>`;
const reta = (x1, y1, x2, y2, c, w, alfa) => `<line x1="${N(x1)}" y1="${N(y1)}" x2="${N(x2)}" y2="${N(y2)}" stroke="${cor(c, alfa)}" stroke-width="${w}"/>`;
const ret = (x, y, w, h, c, classe, i, dica, alfa) => `<rect class="${classe}" style="--i:${i}" x="${N(x)}" y="${N(y)}" width="${N(Math.max(0, w))}" height="${N(Math.max(0, h))}" rx="${N(Math.min(4, w / 2, h / 2))}" fill="${cor(c, alfa)}"><title>${esc(dica)}</title></rect>`;

function legenda(series, w, y, tam, c, linhas) {
  const lado = tam * 0.8;
  const larguras = series.map((s) => lado + 10 + larg(s.nome, tam) + 36);
  let x = (w - larguras.reduce((a, b) => a + b, 0) + 36) / 2;
  return series.map((s, k) => {
    const g = (linhas ? reta(x, y - tam * 0.35, x + lado, y - tam * 0.35, s.cor, 5, s.alfa) : ret(x, y - lado, lado, lado, s.cor, '', 0, s.nome, s.alfa)) + txt(x + lado + 10, y, s.nome, { tam, c });
    x += larguras[k];
    return g;
  }).join('');
}

function svgBarras(w, h, { titulo, itens, series, cor: base, pt, letra, semTitulo }) {
  const tam = pt * PT;
  const topo = semTitulo ? 16 : 28 + tam * 2.1;
  const pe = series ? tam * 2.3 : 24;
  const nomes = Math.min(w * 0.42, Math.max(...itens.map((i) => larg(i.nome, tam))) + 12);
  const x0 = 32 + nomes + 14;
  const total = (i) => (series ? i.valores.reduce((a, b) => a + b, 0) : i.n);
  const maior = Math.max(1, ...itens.map(total));
  const cheia = w - x0 - (series ? 40 : 40 + larg(maior, tam, true) + 12);
  const passo = (h - topo - pe) / itens.length;
  const alto = passo / (itens.length > 5 ? 1.5 : 1.8);
  const linhas = itens.map((it, i) => {
    const y = topo + passo * i + (passo - alto) / 2;
    const meio = y + alto / 2 + tam * 0.35;
    const nome = txt(x0 - 14, meio, cabe(it.nome, tam, nomes), { tam, c: letra, a: 'end', extra: marca(it) });
    if (!series) {
      const comp = (it.n / maior) * cheia;
      return nome + ret(x0, y, Math.max(it.n ? 4 : 0, comp), alto, it.cor || base, 'g-cresce', i, `${it.nome}: ${it.n}`) + txt(x0 + comp + 12, meio, it.n, { tam, c: letra, b: true, extra: ` class="g-surge" style="--i:${i}"` });
    }
    let x = x0;
    return nome + `<g class="g-cresce" style="--i:${i}">${series.map((s, k) => {
      const v = it.valores[k];
      const comp = (v / maior) * cheia;
      const p = v ? ret(x, y, comp - 3, alto, s.cor, '', i, `${it.nome}, ${s.nome.toLowerCase()}: ${v}`, s.alfa) + (v >= maior * 0.04 && comp > larg(v, tam, true) + 8 ? txt(x + comp / 2, meio, v, { tam, c: s.letra, b: true, a: 'middle' }) : '') : '';
      x += comp;
      return p;
    }).join('')}</g>`;
  }).join('');
  return linhas + reta(x0, topo, x0, h - pe, letra, 1.5, 18) + (series ? legenda(series, w, h - tam * 0.8, tam, letra) : '');
}

function svgColunas(w, h, { tipo, itens, series, cor: base, pt, letra, fundo, compacto, raso, agrupado }) {
  const tam = pt * PT;
  const n = itens.length;
  const topo = 28 + tam * 2.6;
  const linha = tam * 1.75; // altura de cada linha da tabela debaixo do gráfico
  const emLinha = tipo === 'linhas';
  const lista = series || [{ nome: 'Demandas', cor: base }];
  const valores = itens.map((i) => (series ? i.valores : [i.n]));
  const maior = Math.max(1, ...valores.map((v) => (emLinha || agrupado ? Math.max(...v) : v.reduce((a, b) => a + b, 0))));
  const { topo: teto, passo: menor } = escala(maior);
  const passo = menor * (raso ? 2 : 1);
  const comTabela = series && !compacto;
  const x0 = comTabela ? 40 + tam + Math.max(...lista.map((s) => larg(s.nome, tam))) + 24 : 32 + larg(teto, tam) + 16;
  const x1 = w - 32;
  const base0 = h - (comTabela ? linha * (lista.length + 1) + 20 : series ? tam * 3.9 : itens.some((i) => i.sub) ? tam * 3.7 : tam * 2.2);
  const lugarX = (i) => x0 + ((x1 - x0) * (i + 0.5)) / n;
  const y = (v) => base0 - (v / teto) * (base0 - topo);
  const cada = (x1 - x0) / n;
  let s = '';
  if (series) for (let v = 0; v <= teto + 1e-9; v += passo) s += reta(x0, y(v), x1, y(v), letra, 1.5, v ? 14 : 30) + txt(x0 - 12, y(v) + tam * 0.35, Math.round(v * 100) / 100, { tam, c: letra, a: 'end', alfa: 80 });
  else s += reta(x0, base0, x1, base0, letra, 1.5, 30);
  const pula = Math.max(1, Math.ceil((Math.max(...itens.map((i) => larg(i.nome, tam))) + 10) / cada));
  itens.forEach((it, i) => { if (i % pula === 0) s += txt(lugarX(i), base0 + linha * 0.72, it.nome, { tam, c: letra, a: 'middle', extra: marca(it) }) + (it.sub ? txt(lugarX(i), base0 + linha * 0.72 + tam * 1.35, it.sub, { tam, c: letra, b: true, a: 'middle' }) : ''); });
  if (emLinha) {
    lista.forEach((g, k) => {
      const pontos = valores.map((v, i) => [lugarX(i), y(v[k] || 0), i]).filter(([, , i]) => valores[i][k] !== null);
      s += `<polyline class="g-traca" style="--i:${k}" pathLength="1" points="${pontos.map((q) => `${N(q[0])},${N(q[1])}`).join(' ')}" fill="none" stroke="${cor(g.cor, g.alfa)}" stroke-width="5.5" stroke-linejoin="round" stroke-linecap="round"/>`
        + pontos.map(([px, py, i]) => `<circle class="g-surge" style="--i:${i}" cx="${N(px)}" cy="${N(py)}" r="8" fill="${cor(g.cor, g.alfa)}" stroke="${cor(fundo || 'bg1')}" stroke-width="3"><title>${esc(`${itens[i].nome}, ${g.nome.toLowerCase()}: ${valores[i][k]}`)}</title></circle>`).join('');
    });
  } else {
    const lar = cada / (n > 5 ? 1.5 : 1.9);
    valores.forEach((v, i) => {
      let soma = 0;
      if (agrupado) { // lado a lado
        const cada1 = lar / v.length;
        s += `<g class="g-sobe" style="--i:${i}">${v.map((q, k) => (q ? ret(lugarX(i) - lar / 2 + cada1 * k + 2, y(q), cada1 - 4, base0 - y(q), lista[k].cor, '', i, `${itens[i].nome}, ${lista[k].nome}: ${q}`, lista[k].alfa) : '')).join('')}</g>`;
        return;
      }
      s += `<g class="g-sobe" style="--i:${i}">${v.map((q, k) => { const de = y(soma); soma += q; const ate = y(soma); return q ? ret(lugarX(i) - lar / 2, ate, lar, de - ate - (k ? 3 : 0), series ? lista[k].cor : itens[i].cor || base, '', i, `${itens[i].nome}${series ? `, ${lista[k].nome.toLowerCase()}` : ''}: ${q}`, series ? lista[k].alfa : 0) : ''; }).join('')}</g>`;
      if (!series) s += txt(lugarX(i), y(soma) - 12, soma, { tam, c: letra, b: true, a: 'middle', extra: ` class="g-surge" style="--i:${i}"` });
    });
  }
  if (comTabela) {
    const t0 = base0 + linha + 6;
    lista.forEach((g, k) => {
      const yl = t0 + linha * k;
      const meio = yl + linha * 0.7;
      s += reta(32, yl, x1, yl, letra, 1, 18) + (emLinha ? reta(32, meio - tam * 0.33, 32 + tam, meio - tam * 0.33, g.cor, 5.5, g.alfa) : ret(34, meio - tam * 0.75, tam * 0.8, tam * 0.8, g.cor, '', 0, g.nome, g.alfa)) + txt(32 + tam + 12, meio, g.nome, { tam, c: letra });
      valores.forEach((v, i) => { s += txt(lugarX(i), meio, v[k] === null ? '' : v[k], { tam: Math.min(tam, (cada * 1.7) / Math.max(1, String(v[k]).length)), c: letra, a: 'middle' }); });
    });
  } else if (series) s += legenda(lista, w, h - tam * 0.8, tam, letra, emLinha);
  return s;
}

function svgRosca(w, h, { itens }) {
  const lado = Math.min(w, h);
  const r = lado * 0.41;
  const total = Math.max(1, itens.reduce((a, i) => a + i.n, 0));
  const arco = (parte, c, alfa, classe) => `<circle class="${classe}" cx="${w / 2}" cy="${h / 2}" r="${N(r)}" fill="none" stroke="${cor(c, alfa)}" stroke-width="${N(lado * 0.082)}" pathLength="100" stroke-dasharray="${N(parte)} 100" transform="rotate(-90 ${w / 2} ${h / 2})"/>`;
  return arco(100, itens[1].cor, itens[1].alfa, '') + (itens[0].n ? arco((itens[0].n / total) * 100, itens[0].cor, 0, 'g-volta') : '');
}

const descricao = ({ titulo, itens, series }) => `${titulo}: ${itens.map((i) => `${i.nome} ${series ? `(${series.map((s, k) => `${s.nome.toLowerCase()} ${i.valores[k] === null ? '–' : i.valores[k]}`).join(', ')})` : i.n}${i.sub ? ` (${i.sub})` : ''}`).join(', ')}`;
function grafico(r, o) {
  const [w, h] = [r.w / PX, r.h / PX];
  const { fundo = 'bg1', letra = 'tx1', pt } = o;
  const g = { ...o, tipo: o.tipo || 'barras', fundo, letra };
  const dentro = o.tipo === 'rosca' ? svgRosca(w, h, g) : (o.semTitulo ? '' : txt(32, 28 + pt * PT * 0.95, cabe(o.titulo, pt * PT * 1.16, w - 60), { tam: pt * PT * 1.16, c: letra, b: true, extra: marca(o) })) + (g.tipo === 'barras' ? svgBarras(w, h, g) : svgColunas(w, h, g));
  return `<div class="s-graf" style="${lugar(r)}${fundo ? `;background:${cor(fundo)};border:${u(1.5)} solid ${cor('tx2')};border-radius:${u(16)}` : ''}"><svg viewBox="0 0 ${N(w)} ${N(h)}" role="img" aria-label="${esc(descricao(o))}">${dentro}</svg></div>`;
}

// ---------- Slides ----------

// Devolve a função que desenha uma página em HTML. fotos(id) = { largura, altura, url }; edita = mostra os espaços vazios (editor)
function pintar(d, { fotos = () => null, edita = false } = {}) {
  return function slide(s) {
    const { traco, reservado } = reservados(s.tipo, s.numero);
    const partes = [];
    let bloco = null;
    const por = (html, efeito, ordem) => partes.push(html.replace(/^<(\w+) class="([^"]*)" style="/, (_, no, classe) => `<${no} class="${classe} an ef-${efeito}"${bloco === null || !edita ? '' : ` data-bloco="${bloco}"`} style="--o:${ordem};`));
    const p = {
      por, grafico: (r, o, efeito, ordem) => por(grafico(r, o), efeito, ordem),
      foto: (r, f, { modo, foco, descr }, efeito, ordem) => por(`<img class="s-foto" style="${lugar(r)};border-radius:${u(10)};object-position:${{ inicio: 'left top', centro: 'center', fim: 'right bottom' }[foco]}${modo === 'inteira' ? ';object-fit:contain' : ''}" src="${esc(f.url)}" alt="${esc(descr)}">`, efeito, ordem),
      bloco: (i) => { bloco = i; },
      vazio: (r, icone, texto) => { if (edita) partes.push(`<div class="s-vazio" data-bloco="${bloco}" style="${lugar(r)};font-size:${u(26)};border-radius:${u(16)}"><span class="material-symbols-outlined" aria-hidden="true">${icone}</span><span>${esc(texto)}</span></div>`); },
    };
    if (s.tipo === 'fixo') partes.push(`<img class="s-arte" src="/apresentacao-arte/${FIXOS[s.n].arquivo}" alt="${esc(FIXOS[s.n].descr)}">`);
    else {
      partes.push(traco);
      desenhista(d, { caixa, grupo, tabela, reservado, edita }, fotos)(p, s);
    }
    const html = partes.join('');
    // As marcas do que é editável são só do editor (no texto, aspas são sempre &quot;, então isto só acha atributos)
    const limpo = edita ? html : html.replace(/ data-ed="[^"]*"(?: data-fantasma)?/g, '');
    return `<div class="s-dentro${s.tipo === 'fixo' ? '' : ' s-fundo'} tr-${transicao(s.tipo)}">${limpo}</div>`;
  };
}

module.exports = { pintar };
