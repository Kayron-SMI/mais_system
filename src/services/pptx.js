// Leitura e montagem de arquivos .pptx (um .zip de arquivos XML), sem depender do PowerPoint.
// Usado pelas Apresentações (src/services/apresentacoes.js): abre o modelo importado, copia os slides e layouts dele e
// desenha textos, cartões, tabelas e gráficos NATIVOS (editáveis no PowerPoint) com as cores e fontes do tema do modelo.
const { unzipSync, zipSync, strToU8, strFromU8 } = require('fflate');
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom');

const NS = {
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  p: 'http://schemas.openxmlformats.org/presentationml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  c: 'http://schemas.openxmlformats.org/drawingml/2006/chart',
  rel: 'http://schemas.openxmlformats.org/package/2006/relationships',
  ct: 'http://schemas.openxmlformats.org/package/2006/content-types',
};
const XMLNS = `xmlns:a="${NS.a}" xmlns:r="${NS.r}" xmlns:p="${NS.p}"`;
const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const TIPO = {
  pres: 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml',
  slide: 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml',
  chart: 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const MAX_MB = 30; // arquivo importado
const MAX_ABERTO = 200 * 1024 * 1024; // tamanho total depois de descompactar
const MAX_PARTES = 6000;
const EMU_PT = 12700;

function erroModelo(msg) {
  const e = new Error(msg);
  e.erroValidacao = true;
  return e;
}

// Texto seguro para XML (tira os caracteres de controle, que deixam o arquivo inválido)
function limpo(v) {
  // eslint-disable-next-line no-control-regex
  return String(v === null || v === undefined ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '');
}
const esc = (v) => limpo(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function parse(txt) {
  if (/<!DOCTYPE|<!ENTITY/i.test(txt)) throw erroModelo('O arquivo tem um conteúdo que não é aceito. Salve de novo pelo PowerPoint e tente outra vez.');
  return new DOMParser({ onError: (nivel, msg) => { if (nivel !== 'warning') throw new Error(msg); } }).parseFromString(txt.replace(/^\ufeff/, ''), 'text/xml');
}
const tags = (no, ns, nome) => Array.from(no.getElementsByTagNameNS(NS[ns], nome));
const tag = (no, ns, nome) => no.getElementsByTagNameNS(NS[ns], nome)[0] || null;
const filhos = (no, nome) => Array.from(no.childNodes).filter((x) => x.nodeType === 1 && (!nome || x.localName === nome));
const filho = (no, ...nomes) => nomes.reduce((n, nome) => (n ? filhos(n, nome)[0] || null : null), no);
const tirar = (no) => { if (no && no.parentNode) no.parentNode.removeChild(no); };

function relDe(parte) {
  const i = parte.lastIndexOf('/');
  return `${parte.slice(0, i + 1)}_rels/${parte.slice(i + 1)}.rels`;
}
function resolver(parte, alvo) {
  if (alvo.startsWith('/')) return alvo.slice(1);
  const pilha = parte.split('/').slice(0, -1);
  for (const x of alvo.split('/')) {
    if (x === '..') pilha.pop();
    else if (x && x !== '.') pilha.push(x);
  }
  return pilha.join('/');
}

class Pptx {
  constructor(buffer) {
    const b = Buffer.from(buffer);
    if (b.length > 4 && b.readUInt32BE(0) === 0xd0cf11e0) throw erroModelo('Este arquivo é do formato antigo (.ppt) ou tem senha para abrir. No PowerPoint, use Salvar como > Apresentação do PowerPoint (.pptx), sem senha.');
    if (b.length < 4 || b.readUInt16BE(0) !== 0x504b) throw erroModelo('O arquivo não é uma apresentação do PowerPoint (.pptx ou .potx).');
    let total = 0;
    let n = 0;
    let zip;
    try {
      zip = unzipSync(b, {
        filter: (f) => {
          total += f.originalSize; n += 1;
          if (total > MAX_ABERTO || n > MAX_PARTES) throw erroModelo('O modelo é grande demais depois de aberto. Tire vídeos ou imagens muito pesadas e tente de novo.');
          return !f.name.endsWith('/');
        },
      });
    } catch (e) {
      if (e.erroValidacao) throw e;
      throw erroModelo('Não foi possível abrir o arquivo: ele parece estar corrompido.');
    }
    this.partes = new Map(Object.entries(zip).map(([k, v]) => [k.replace(/\\/g, '/').replace(/^\//, ''), v]));
    this.docs = new Map();
    if (!this.partes.has('[Content_Types].xml') || !this.partes.has('_rels/.rels')) throw erroModelo('O arquivo não é uma apresentação do PowerPoint (.pptx ou .potx).');
    const raiz = this.rels('').find((r) => r.tipo.endsWith('/officeDocument'));
    this.pres = raiz && raiz.alvo;
    const tipo = this.pres && this.tipoDe(this.pres);
    if (!tipo || !/presentationml/.test(tipo) || !this.partes.has(this.pres)) throw erroModelo('O arquivo não é uma apresentação do PowerPoint (.pptx ou .potx).');
    if (/macroEnabled/i.test(tipo) || [...this.partes.keys()].some((k) => /vbaProject/i.test(k))) throw erroModelo('Apresentações com macros não são aceitas. Salve como .pptx (sem macros) e importe de novo.');
    const d = this.xml(this.pres);
    const tam = tag(d, 'p', 'sldSz');
    this.L = Number(tam && tam.getAttribute('cx')) || 12192000;
    this.A = Number(tam && tam.getAttribute('cy')) || 6858000;
    const relsPres = this.rels(this.pres);
    const alvo = (id) => { const r = relsPres.find((x) => x.id === id); return r && this.partes.has(r.alvo) ? r.alvo : null; };
    this.slides = tags(d, 'p', 'sldId').map((s) => alvo(s.getAttributeNS(NS.r, 'id'))).filter(Boolean);
    this.mestres = tags(d, 'p', 'sldMasterId').map((s) => alvo(s.getAttributeNS(NS.r, 'id'))).filter(Boolean);
    this.layouts = [];
    for (const m of this.mestres) {
      const rm = this.rels(m);
      for (const l of tags(this.xml(m), 'p', 'sldLayoutId')) {
        const r = rm.find((x) => x.id === l.getAttributeNS(NS.r, 'id'));
        if (r && this.partes.has(r.alvo)) this.layouts.push({ parte: r.alvo, mestre: m });
      }
    }
    if (!this.layouts.length) throw erroModelo('O modelo não tem nenhum layout de slide. Salve de novo pelo PowerPoint e importe outra vez.');
    this.novos = []; // slides gerados, na ordem
    this.seq = 0;
  }

  xml(parte) {
    if (!this.docs.has(parte)) {
      const bruto = this.partes.get(parte);
      if (!bruto) throw erroModelo('O modelo está incompleto. Abra no PowerPoint, salve de novo e importe outra vez.');
      try { this.docs.set(parte, parse(strFromU8(bruto))); } catch (e) {
        if (e.erroValidacao) throw e;
        throw erroModelo('O modelo tem uma parte que não pôde ser lida. Abra no PowerPoint, salve de novo e importe outra vez.');
      }
    }
    return this.docs.get(parte);
  }

  gravar(parte, conteudo, tipo) {
    this.docs.delete(parte);
    this.partes.set(parte, typeof conteudo === 'string' ? strToU8(conteudo) : conteudo);
    if (tipo) this.registrarTipo(parte, tipo);
  }

  tipoDe(parte) {
    const d = this.xml('[Content_Types].xml');
    const o = tags(d, 'ct', 'Override').find((x) => x.getAttribute('PartName').toLowerCase() === `/${parte}`.toLowerCase());
    if (o) return o.getAttribute('ContentType');
    const ext = parte.split('.').pop().toLowerCase();
    const p = tags(d, 'ct', 'Default').find((x) => x.getAttribute('Extension').toLowerCase() === ext);
    return p ? p.getAttribute('ContentType') : null;
  }

  registrarTipo(parte, tipo) {
    const d = this.xml('[Content_Types].xml');
    tags(d, 'ct', 'Override').filter((x) => x.getAttribute('PartName') === `/${parte}`).forEach(tirar);
    const o = d.createElementNS(NS.ct, 'Override');
    o.setAttribute('PartName', `/${parte}`);
    o.setAttribute('ContentType', tipo);
    d.documentElement.appendChild(o);
  }

  rels(parte) {
    const arq = relDe(parte);
    if (!this.partes.has(arq)) return [];
    return tags(this.xml(arq), 'rel', 'Relationship').map((r) => ({
      id: r.getAttribute('Id'), tipo: r.getAttribute('Type'), externo: r.getAttribute('TargetMode') === 'External',
      bruto: r.getAttribute('Target'), alvo: r.getAttribute('TargetMode') === 'External' ? null : resolver(parte, r.getAttribute('Target')),
    }));
  }

  gravarRels(parte, lista) {
    this.gravar(relDe(parte), `${CAB}<Relationships xmlns="${NS.rel}">${lista.map((r) => `<Relationship Id="${esc(r.id)}" Type="${esc(r.tipo)}" Target="${esc(r.externo ? r.bruto : `/${r.alvo}`)}"${r.externo ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`);
  }

  layoutDe(slide) {
    const r = this.rels(slide).find((x) => x.tipo.endsWith('/slideLayout'));
    return this.layouts.find((l) => r && l.parte === r.alvo) || this.layouts[0];
  }

  // Cores do tema de um layout: { accent: 'accent1', destaque: 'RRGGBB', texto: 'FFFFFF' }. accent = a primeira cor de
  // destaque do tema que aparece bem sobre o fundo; texto = branco ou preto, o que se lê melhor em cima dela.
  cores(layout) {
    const tema = this.rels(layout.mestre).find((x) => x.tipo.endsWith('/theme'));
    const esquema = tema && this.partes.has(tema.alvo) ? tag(this.xml(tema.alvo), 'a', 'clrScheme') : null;
    const mapa = tag(this.xml(layout.mestre), 'p', 'clrMap');
    const cor = (nome) => {
      const real = (mapa && mapa.getAttribute(nome)) || nome;
      const el = esquema && filhos(filho(esquema, real) || esquema)[0];
      const v = el && (el.getAttribute('lastClr') || el.getAttribute('val'));
      return /^[0-9a-f]{6}$/i.test(v || '') ? v : null;
    };
    const fundo = cor('bg1') || 'FFFFFF';
    const accent = ['accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'].find((n) => cor(n) && contraste(cor(n), fundo) >= 2) || 'tx1';
    const destaque = cor(accent) || '333333';
    return { accent, destaque, sobre: contraste(destaque, 'FFFFFF') >= 3 ? 'FFFFFF' : '1A1A1A' };
  }

  // Posição e tamanho de fonte que um espaço reservado (título, corpo...) herda do layout e do mestre
  herdado(layout, ph) {
    const titulo = /title/i.test(ph.tipo);
    const familia = (t) => (/title/i.test(t) && t !== 'subTitle' ? 'title' : t === 'subTitle' ? 'subTitle' : t);
    const noLayout = formas(this.xml(layout.parte)).filter((s) => s.ph);
    const l = noLayout.find((s) => s.ph.idx === ph.idx && familia(s.ph.tipo) === familia(ph.tipo)) || noLayout.find((s) => familia(s.ph.tipo) === familia(ph.tipo));
    const tipoMestre = titulo && ph.tipo !== 'subTitle' ? 'title' : ['dt', 'ftr', 'sldNum'].includes(ph.tipo) ? ph.tipo : 'body';
    const m = formas(this.xml(layout.mestre)).find((s) => s.ph && s.ph.tipo === tipoMestre);
    const estilos = tag(this.xml(layout.mestre), 'p', 'txStyles');
    const estilo = estilos && filho(estilos, tipoMestre === 'title' ? 'titleStyle' : 'bodyStyle', 'lvl1pPr', 'defRPr');
    const tam = (s) => { const x = s && filho(s.no, 'txBody', 'lstStyle', 'lvl1pPr', 'defRPr'); return x && Number(x.getAttribute('sz')); };
    return {
      rect: (l && l.rect) || (m && m.rect) || null,
      sz: (tam(l) || tam(m) || Number(estilo && estilo.getAttribute('sz')) || (tipoMestre === 'title' ? 4400 : 1800)) / 100,
    };
  }

  // ---------- Montagem ----------

  // Slide novo (vazio) sobre um layout, ou cópia de um slide do modelo. Devolve { parte, doc, layout }
  novoSlide(base) {
    const parte = `ppt/slides/slide${1001 + this.seq++}.xml`;
    if (base.slide) {
      const layout = this.layoutDe(base.slide);
      const doc = parse(new XMLSerializer().serializeToString(this.xml(base.slide)));
      // A cópia não leva anotações, comentários nem ligações para outros slides do modelo (eles não vão na apresentação)
      const fora = this.rels(base.slide).filter((r) => /\/(notesSlide|comments|slide|tags)$/.test(r.tipo) || /comment/i.test(r.tipo));
      const ids = new Set(fora.map((r) => r.id));
      for (const nome of ['hlinkClick', 'hlinkHover', 'hlinkMouseOver']) {
        tags(doc, 'a', nome).filter((h) => ids.has(h.getAttributeNS(NS.r, 'id')) || /^ppaction:\/\/(hlinkshowjump|hlinksldjump|customshow)/.test(h.getAttribute('action') || '')).forEach(tirar);
      }
      tags(doc, 'p', 'custDataLst').forEach(tirar);
      doc.documentElement.removeAttribute('show');
      const s = { parte, doc, layout, rels: this.rels(base.slide).filter((r) => !ids.has(r.id)) };
      this.novos.push(s);
      return s;
    }
    const layout = this.layouts.find((l) => l.parte === base.layout) || this.layouts[0];
    const mapa = filho(this.xml(layout.parte).documentElement, 'clrMapOvr');
    const doc = parse(`<p:sld ${XMLNS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>${mapa ? '' : '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>'}</p:sld>`);
    if (mapa) doc.documentElement.appendChild(doc.importNode(mapa, true));
    const s = { parte, doc, layout, rels: [{ id: 'rId1', tipo: `${REL}slideLayout`, alvo: layout.parte }] };
    this.novos.push(s);
    return s;
  }

  // Acrescenta formas (texto XML com __ID__ no lugar do número) ao slide
  desenhar(slide, xml) {
    if (!xml) return;
    let id = Math.max(1, ...tags(slide.doc, 'p', 'cNvPr').map((x) => Number(x.getAttribute('id')) || 0));
    const frag = parse(`<x ${XMLNS} xmlns:c="${NS.c}">${xml.replace(/__ID__/g, () => String(++id))}</x>`);
    const arvore = tag(slide.doc, 'p', 'spTree');
    const ext = filho(arvore, 'extLst');
    for (const n of filhos(frag.documentElement)) arvore.insertBefore(slide.doc.importNode(n, true), ext);
  }

  novoRel(slide, tipo, alvo) {
    let n = slide.rels.length + 1;
    while (slide.rels.some((r) => r.id === `rId${n}`)) n += 1;
    slide.rels.push({ id: `rId${n}`, tipo: REL + tipo, alvo });
    return `rId${n}`;
  }

  // Gráfico de barras nativo, com a planilha embutida (Editar dados funciona no PowerPoint)
  grafico(slide, r, { titulo, itens, cor, pt }) {
    const n = 1001 + this.seq++;
    const parte = `ppt/charts/chart${n}.xml`;
    const plan = `ppt/embeddings/planilha${n}.xlsx`;
    this.gravar(plan, planilha(titulo, itens), TIPO.xlsx);
    this.gravar(parte, xmlGrafico({ titulo, itens, cor, pt }), TIPO.chart);
    this.gravarRels(parte, [{ id: 'rId1', tipo: `${REL}package`, alvo: plan }]);
    const id = this.novoRel(slide, 'chart', parte);
    const descr = `${titulo}: ${itens.map((i) => `${i.nome} ${i.n}`).join(', ')}`;
    this.desenhar(slide, `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="__ID__" name="${esc(titulo)}" descr="${esc(descr)}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${xfrm(r, 'p')}<a:graphic><a:graphicData uri="${NS.c}"><c:chart r:id="${id}"/></a:graphicData></a:graphic></p:graphicFrame>`);
  }

  // Fecha a apresentação: só os slides gerados, sem sobras do modelo (slides de exemplo, anotações, comentários)
  salvar({ titulo, autor }) {
    const d = this.xml(this.pres);
    const ser = new XMLSerializer();
    for (const s of this.novos) {
      this.gravar(s.parte, CAB + ser.serializeToString(s.doc.documentElement), TIPO.slide);
      this.gravarRels(s.parte, s.rels);
    }
    const relsPres = this.rels(this.pres).filter((r) => !r.tipo.endsWith('/slide'));
    let n = 1;
    const livre = () => { while (relsPres.some((r) => r.id === `rId${n}`)) n += 1; return `rId${n}`; };
    let lista = tag(d, 'p', 'sldIdLst');
    if (lista) filhos(lista).forEach(tirar);
    else {
      lista = d.createElementNS(NS.p, 'p:sldIdLst');
      const antes = ['handoutMasterIdLst', 'notesMasterIdLst', 'sldMasterIdLst'].map((x) => filho(d.documentElement, x)).find(Boolean);
      d.documentElement.insertBefore(lista, antes.nextSibling);
    }
    this.novos.forEach((s, i) => {
      const id = livre();
      relsPres.push({ id, tipo: `${REL}slide`, alvo: s.parte });
      const el = d.createElementNS(NS.p, 'p:sldId');
      el.setAttribute('id', String(256 + i));
      el.setAttributeNS(NS.r, 'r:id', id);
      lista.appendChild(el);
    });
    // Seções e apresentações personalizadas apontam para slides que não existem mais
    tirar(filho(d.documentElement, 'custShowLst'));
    const ext = filho(d.documentElement, 'extLst');
    if (ext) {
      filhos(ext, 'ext').filter((e) => e.getAttribute('uri') === '{521415D9-36F7-43E2-AB2F-B90AF26B5E84}').forEach(tirar);
      if (!filhos(ext).length) tirar(ext);
    }
    this.gravarRels(this.pres, relsPres);
    this.registrarTipo(this.pres, TIPO.pres); // .potx vira .pptx
    // Propriedades do arquivo: as do modelo (autor, título, miniatura) não valem para a apresentação gerada
    const agora = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const raiz = this.rels('').filter((r) => !/\/(thumbnail|core-properties|custom-properties)$/.test(r.tipo));
    raiz.push({ id: 'rIdPropriedades', tipo: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', alvo: 'docProps/core.xml' });
    this.gravar('docProps/core.xml', `${CAB}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(titulo)}</dc:title><dc:creator>${esc(autor)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${agora}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${agora}</dcterms:modified></cp:coreProperties>`, 'application/vnd.openxmlformats-package.core-properties+xml');
    this.gravarRels('', raiz);
    for (const [parte, doc] of this.docs) if (parte !== '[Content_Types].xml' && !parte.endsWith('.rels')) this.partes.set(parte, strToU8(CAB + ser.serializeToString(doc.documentElement)));

    // Fica só o que é alcançado a partir da raiz
    const usadas = new Set(['[Content_Types].xml', '_rels/.rels']);
    const fila = [''];
    while (fila.length) {
      for (const r of this.rels(fila.pop())) {
        if (r.externo || !this.partes.has(r.alvo) || usadas.has(r.alvo)) continue;
        usadas.add(r.alvo);
        if (this.partes.has(relDe(r.alvo))) usadas.add(relDe(r.alvo));
        fila.push(r.alvo);
      }
    }
    const tipos = this.xml('[Content_Types].xml');
    tags(tipos, 'ct', 'Override').filter((o) => !usadas.has(o.getAttribute('PartName').slice(1))).forEach(tirar);
    this.partes.set('[Content_Types].xml', strToU8(CAB + ser.serializeToString(tipos.documentElement)));
    const saida = {};
    for (const parte of ['[Content_Types].xml', '_rels/.rels', ...usadas]) {
      saida[parte] = [this.partes.get(parte), { level: /\.(png|jpe?g|gif|mp4|xlsx|wmf)$/i.test(parte) ? 0 : 6 }];
    }
    return Buffer.from(zipSync(saida));
  }
}

// ---------- Leitura das formas ----------

function lerRect(no) {
  const x = no.localName === 'graphicFrame' ? filho(no, 'xfrm') : filho(no, no.localName === 'grpSp' ? 'grpSpPr' : 'spPr', 'xfrm');
  const off = x && filho(x, 'off');
  const ext = x && filho(x, 'ext');
  if (!off || !ext) return null;
  return { x: Number(off.getAttribute('x')), y: Number(off.getAttribute('y')), w: Number(ext.getAttribute('cx')), h: Number(ext.getAttribute('cy')) };
}
// Formas de um slide/layout/mestre: { no, nome: 'sp'|'pic'|..., ph: { tipo, idx } | null, rect, texto, noGrupo }
function formas(doc) {
  const lista = [];
  const andar = (no, noGrupo) => {
    for (const f of filhos(no)) {
      if (!['sp', 'pic', 'graphicFrame', 'grpSp', 'cxnSp', 'AlternateContent'].includes(f.localName)) continue;
      const nv = filhos(f)[0];
      const phEl = f.localName === 'grpSp' ? null : nv && filho(nv, 'nvPr', 'ph');
      lista.push({
        no: f, nome: f.localName, noGrupo, rect: lerRect(f),
        ph: phEl ? { tipo: phEl.getAttribute('type') || 'obj', idx: phEl.getAttribute('idx') || '0' } : null,
        texto: f.localName === 'sp' ? textoDe(f) : '',
      });
      if (f.localName === 'grpSp') andar(f, true);
    }
  };
  const arvore = tag(doc, 'p', 'spTree');
  if (arvore) andar(arvore, false);
  return lista;
}
const textoPar = (par) => filhos(par).map((x) => (x.localName === 'br' ? '\n' : ['r', 'fld'].includes(x.localName) ? (filho(x, 't') || { textContent: '' }).textContent : '')).join('');
const textoDe = (no) => tags(no, 'a', 'p').map(textoPar).join('\n').trim();

// Troca o texto de uma forma por parágrafos simples, mantendo a formatação do primeiro trecho
function trocarTexto(sp, linhas, sz) {
  const corpo = filho(sp, 'txBody');
  const doc = sp.ownerDocument;
  const pars = filhos(corpo, 'p');
  const modelo = pars[0];
  const pPr = modelo && filho(modelo, 'pPr');
  const run = modelo && filho(modelo, 'r', 'rPr');
  linhas.forEach((t, i) => {
    const par = doc.createElementNS(NS.a, 'a:p');
    if (pPr) par.appendChild(pPr.cloneNode(true));
    const r = doc.createElementNS(NS.a, 'a:r');
    const rPr = run ? run.cloneNode(true) : doc.createElementNS(NS.a, 'a:rPr');
    if (sz) rPr.setAttribute('sz', String(Math.round(sz * (i ? 0.6 : 1)) * 100));
    r.appendChild(rPr);
    const tx = doc.createElementNS(NS.a, 'a:t');
    tx.appendChild(doc.createTextNode(limpo(t).replace(/\n/g, ' ')));
    r.appendChild(tx);
    par.appendChild(r);
    corpo.appendChild(par);
  });
  pars.forEach(tirar);
}

// ---------- Marcadores {{...}} ----------

const MARCA = /\{\{([^{}]{1,60})\}\}/g;
const chaveMarca = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '');
const marcasDe = (texto) => [...String(texto).matchAll(MARCA)].map((m) => chaveMarca(m[1]));

// Troca os marcadores dentro de um nó. O PowerPoint costuma partir um texto em vários trechos (correção ortográfica):
// a busca é no parágrafo inteiro, e o valor entra no trecho em que o marcador começa (com a formatação dele).
function trocarMarcas(no, valores) {
  for (const par of tags(no, 'a', 'p')) {
    const trechos = [];
    let pos = 0;
    for (const x of filhos(par)) {
      if (x.localName === 'br') { pos += 1; continue; }
      const t = ['r', 'fld'].includes(x.localName) ? filho(x, 't') : null;
      if (!t) continue;
      trechos.push({ no: x, t, ini: pos, txt: t.textContent });
      pos += t.textContent.length;
    }
    const achados = [...textoPar(par).matchAll(MARCA)].reverse();
    let mudou = false;
    for (const m of achados) {
      const v = valores[chaveMarca(m[1])];
      if (v === undefined) continue;
      const fim = m.index + m[0].length;
      let posto = false;
      for (const x of trechos) {
        const a = Math.max(m.index, x.ini) - x.ini;
        const b = Math.min(fim, x.ini + x.txt.length) - x.ini;
        if (b <= a) continue;
        x.novo = x.novo === undefined ? x.txt : x.novo;
        x.novo = x.novo.slice(0, a) + (posto ? '' : limpo(v)) + x.novo.slice(b);
        posto = true;
        mudou = true;
      }
    }
    if (!mudou) continue;
    for (const x of trechos) {
      if (x.novo === undefined) continue;
      const linhas = x.novo.split('\n');
      x.t.textContent = linhas[0];
      let depois = x.no;
      for (const l of linhas.slice(1)) {
        const br = par.ownerDocument.createElementNS(NS.a, 'a:br');
        const rPr = filho(x.no, 'rPr');
        if (rPr) br.appendChild(rPr.cloneNode(true));
        const r = x.no.cloneNode(true);
        filho(r, 't').textContent = l;
        par.insertBefore(br, depois.nextSibling);
        par.insertBefore(r, br.nextSibling);
        depois = r;
      }
    }
  }
}

// ---------- Desenho (XML das formas) ----------

const N = (v) => Math.round(v);
const xfrm = (r, ns = 'a') => `<${ns}:xfrm><a:off x="${N(r.x)}" y="${N(r.y)}"/><a:ext cx="${N(Math.max(1, r.w))}" cy="${N(Math.max(1, r.h))}"/></${ns}:xfrm>`;
const LINHA = '<a:solidFill><a:schemeClr val="tx1"><a:alpha val="18000"/></a:schemeClr></a:solidFill>';
function runs(lista) {
  return lista.map((r) => String(limpo(r.t)).split('\n').map((l, i) => `${i ? '<a:br/>' : ''}<a:r><a:rPr lang="pt-BR" sz="${N(r.pt * 100)}"${r.b ? ' b="1"' : ' b="0"'} dirty="0">${r.cor === 'herda' ? '' : `<a:solidFill>${/^[0-9A-F]{6}$/i.test(r.cor || '') ? `<a:srgbClr val="${r.cor}"/>` : `<a:schemeClr val="${r.cor || 'tx1'}">${r.suave ? '<a:alpha val="70000"/>' : ''}</a:schemeClr>`}</a:solidFill>`}</a:rPr><a:t>${esc(l)}</a:t></a:r>`).join('')).join('');
}
// Caixa de texto. pars: [{ runs: [{ t, pt, b, cor, suave }], depois }]; painel = fundo do tema com borda fina
function caixa(r, pars, { painel = false, margem = 0, ancora = 't', alinhar = 'l', nome = 'Texto' } = {}) {
  return `<p:sp><p:nvSpPr><p:cNvPr id="__ID__" name="${esc(nome)}"/><p:cNvSpPr${painel ? '' : ' txBox="1"'}/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(r)}`
    + (painel ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${N(Math.min(16000, (76200 / Math.min(r.w, r.h)) * 100000))}"/></a:avLst></a:prstGeom><a:solidFill><a:schemeClr val="bg1"/></a:solidFill><a:ln w="9525">${LINHA}</a:ln>` : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/>')
    + `</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="${N(margem)}" tIns="${N(margem)}" rIns="${N(margem)}" bIns="${N(margem)}" anchor="${ancora}"><a:noAutofit/></a:bodyPr><a:lstStyle/>`
    + (pars.length ? pars : [{ runs: [] }]).map((q) => `<a:p><a:pPr marL="0" indent="0" algn="${alinhar}"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef><a:spcAft><a:spcPts val="${N((q.depois || 0) * 100)}"/></a:spcAft><a:buNone/></a:pPr>${runs(q.runs)}</a:p>`).join('')
    + '</p:txBody></p:sp>';
}
// Texto num espaço reservado do layout (título, subtítulo, número do slide): herda posição, fonte e cor do modelo
function reservado(ph, nome, linhas, { rect = null, sz = null, campo = null } = {}) {
  const attr = `${ph.tipo === 'obj' ? '' : ` type="${ph.tipo}"`}${ph.idx && ph.idx !== '0' ? ` idx="${esc(ph.idx)}"` : ''}`;
  const rPr = `<a:rPr lang="pt-BR"${sz ? ` sz="${N(sz) * 100}"` : ''} dirty="0"/>`;
  return `<p:sp><p:nvSpPr><p:cNvPr id="__ID__" name="${esc(nome)}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph${attr}/></p:nvPr></p:nvSpPr><p:spPr>${rect ? xfrm(rect) : ''}</p:spPr><p:txBody><a:bodyPr${rect ? ' anchor="ctr"' : ''}/><a:lstStyle/>${campo
    ? `<a:p><a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum">${rPr}<a:t>‹nº›</a:t></a:fld></a:p>`
    : linhas.map((l) => `<a:p><a:r>${rPr}<a:t>${esc(l).replace(/\n/g, ' ')}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`;
}
// Tabela nativa. colunas: [{ nome, w }] (EMU); linhas: [[{ t, b }]]; alturas: EMU por linha
function tabela(r, { colunas, linhas, alturas, cabecalho, pt, cores, margem }) {
  const borda = (n, some) => `<a:${n}${some ? ' w="0"><a:noFill/>' : ` w="6350">${LINHA}`}</a:${n}>`;
  const celula = (c, cab) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="l"/>${runs([{ t: c.t, pt, b: cab || c.b, cor: cab ? cores.sobre : 'tx1' }])}</a:p></a:txBody><a:tcPr marL="${margem.x}" marR="${margem.x}" marT="${margem.y}" marB="${margem.y}" anchor="ctr">${borda('lnL', true)}${borda('lnR', true)}${borda('lnT', true)}${borda('lnB', cab)}<a:solidFill><a:schemeClr val="${cab ? cores.accent : 'bg1'}"/></a:solidFill></a:tcPr></a:tc>`;
  const total = cabecalho + alturas.reduce((a, b) => a + b, 0);
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="__ID__" name="Lista de demandas"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${xfrm({ ...r, h: total }, 'p')}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid>${colunas.map((c) => `<a:gridCol w="${N(c.w)}"/>`).join('')}</a:tblGrid><a:tr h="${N(cabecalho)}">${colunas.map((c) => celula({ t: c.nome }, true)).join('')}</a:tr>${linhas.map((l, i) => `<a:tr h="${N(alturas[i])}">${l.map((c) => celula(c, false)).join('')}</a:tr>`).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

function xmlGrafico({ titulo, itens, cor, pt }) {
  const letra = (tam, b) => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${N(tam * 100)}" b="${b ? 1 : 0}"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="pt-BR"/></a:p></c:txPr>`;
  const n = itens.length;
  return `${CAB}<c:chartSpace xmlns:c="${NS.c}" xmlns:a="${NS.a}" xmlns:r="${NS.r}"><c:date1904 val="0"/><c:roundedCorners val="0"/><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${N(pt * 116)}" b="1"/></a:pPr><a:r><a:rPr lang="pt-BR" sz="${N(pt * 116)}" b="1"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill></a:rPr><a:t>${esc(titulo)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>`
    + `<c:barChart><c:barDir val="bar"/><c:grouping val="clustered"/><c:varyColors val="0"/><c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:strRef><c:f>Dados!$B$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>Demandas</c:v></c:pt></c:strCache></c:strRef></c:tx><c:spPr><a:solidFill><a:schemeClr val="${cor}"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/>`
    + `<c:dLbls><c:numFmt formatCode="0" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${letra(pt, true)}<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`
    + `<c:cat><c:strRef><c:f>Dados!$A$2:$A$${n + 1}</c:f><c:strCache><c:ptCount val="${n}"/>${itens.map((i, k) => `<c:pt idx="${k}"><c:v>${esc(i.nome)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef></c:cat>`
    + `<c:val><c:numRef><c:f>Dados!$B$2:$B$${n + 1}</c:f><c:numCache><c:formatCode>0</c:formatCode><c:ptCount val="${n}"/>${itens.map((i, k) => `<c:pt idx="${k}"><c:v>${Number(i.n) || 0}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:val></c:ser><c:gapWidth val="${n > 5 ? 50 : 80}"/><c:axId val="111111111"/><c:axId val="222222222"/></c:barChart>`
    + `<c:catAx><c:axId val="111111111"/><c:scaling><c:orientation val="maxMin"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln w="9525">${LINHA}</a:ln></c:spPr>${letra(pt)}<c:crossAx val="222222222"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`
    + `<c:valAx><c:axId val="222222222"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="1"/><c:axPos val="t"/><c:numFmt formatCode="0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="111111111"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`
    + `<c:spPr><a:noFill/></c:spPr></c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:schemeClr val="bg1"/></a:solidFill><a:ln w="9525">${LINHA}</a:ln></c:spPr>${letra(pt)}<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`;
}

// Planilha mínima com os dados do gráfico (A = nome, B = quantidade)
function planilha(titulo, itens) {
  const M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const txt = (ref, v) => `<c r="${ref}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
  const arq = {
    '[Content_Types].xml': `${CAB}<Types xmlns="${NS.ct}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    '_rels/.rels': `${CAB}<Relationships xmlns="${NS.rel}"><Relationship Id="rId1" Type="${REL}officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${CAB}<workbook xmlns="${M}" xmlns:r="${NS.r}"><sheets><sheet name="Dados" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${CAB}<Relationships xmlns="${NS.rel}"><Relationship Id="rId1" Type="${REL}worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': `${CAB}<worksheet xmlns="${M}"><sheetData><row r="1">${txt('A1', titulo)}${txt('B1', 'Demandas')}</row>${itens.map((i, k) => `<row r="${k + 2}">${txt(`A${k + 2}`, i.nome)}<c r="B${k + 2}"><v>${Number(i.n) || 0}</v></c></row>`).join('')}</sheetData></worksheet>`,
  };
  return zipSync(Object.fromEntries(Object.entries(arq).map(([k, v]) => [k, strToU8(v)])));
}

function luminancia(hex) {
  const v = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
function contraste(a, b) {
  const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

module.exports = {
  Pptx, NS, XMLNS, CAB, REL, MAX_MB, EMU_PT, erroModelo, esc, limpo, tags, tag, filho, filhos, tirar, formas, textoDe, trocarTexto,
  marcasDe, trocarMarcas, caixa, reservado, tabela,
};
