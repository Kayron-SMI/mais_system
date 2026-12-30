// Modelos que já vêm no sistema para as Apresentações, no padrão visual da Mais Internet (fundo azul com a rede, faixa
// branca com o logo e os selos), montados na hora a partir das imagens de src/assets/apresentacao:
// - modeloPadrao(): os layouts e os slides fixos (Missão, visão e valores; Nossas 4 chaves). Quem monta: apresentacao-mais.js;
// - modeloExemplo(): o mesmo visual, com slides de exemplo cheios de marcadores {{...}}, para baixar e adaptar.
// Medidas em pixels de um slide de 1920 x 1080 (as do padrão original). A área livre vai até y = 872: a faixa branca
// começa em 920 e o selo Great Place To Work sobe até 900.
const fs = require('fs');
const path = require('path');
const { zipSync, strToU8 } = require('fflate');
const { NS, XMLNS, CAB, REL, esc, caixa } = require('./pptx');

const PX = 6350;
const L = 1920 * PX;
const A = 1080 * PX;
const R = (x, y, w, h) => ({ x: x * PX, y: y * PX, w: w * PX, h: h * PX });
const CT = 'application/vnd.openxmlformats-officedocument.';
const IMAGENS = path.join(__dirname, '..', 'assets', 'apresentacao');
const FIXOS = [
  { arquivo: 'missao.jpg', nome: 'Missão, visão e valores', descr: 'Missão, visão e valores da Mais Internet' },
  { arquivo: 'chaves.jpg', nome: 'Nossas 4 chaves', descr: 'Nossas 4 chaves: segurança, confiança, excelência e sucesso' },
];
const LAYOUT = { capa: 1, conteudo: 2, titulo: 3, fim: 4, imagem: 5 };
const layoutParte = (nome) => `ppt/slideLayouts/slideLayout${LAYOUT[nome]}.xml`;

const pos = (r) => `<a:xfrm><a:off x="${Math.round(r.x)}" y="${Math.round(r.y)}"/><a:ext cx="${Math.round(r.w)}" cy="${Math.round(r.h)}"/></a:xfrm>`;
const ph = (id, nome, attr, r, { corpo = '<a:bodyPr/>', estilo = '', texto = '' } = {}) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${nome}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph ${attr}/></p:nvPr></p:nvSpPr><p:spPr>${r ? pos(r) : ''}</p:spPr><p:txBody>${corpo}<a:lstStyle>${estilo}</a:lstStyle><a:p>${texto}</a:p></p:txBody></p:sp>`;
const nivel = (sz, cor, b, { fonte = '+mn-lt', alinhar = 'l', extra = '', linha = 100 } = {}) => `<a:lvl1pPr marL="0" indent="0" algn="${alinhar}"><a:lnSpc><a:spcPct val="${linha * 1000}"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef><a:buNone/><a:defRPr sz="${sz}" b="${b ? 1 : 0}"${extra}><a:solidFill><a:schemeClr val="${cor}"/></a:solidFill><a:latin typeface="${fonte}"/></a:defRPr></a:lvl1pPr>`;
const faixa = (id, r) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Traço"/><p:cNvSpPr/><p:nvPr userDrawn="1"/></p:nvSpPr><p:spPr>${pos(r)}<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 50000"/></a:avLst></a:prstGeom><a:solidFill><a:schemeClr val="accent1"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
const arvore = (formas) => `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${formas}</p:spTree>`;
const texto = (t) => `<a:r><a:rPr lang="pt-BR"/><a:t>${esc(t)}</a:t></a:r>`;
const numero = '<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="pt-BR"/><a:t>‹nº›</a:t></a:fld>';
const LIVRE = (ancora) => `<a:bodyPr lIns="0" tIns="0" rIns="0" bIns="0" anchor="${ancora}"><a:normAutofit/></a:bodyPr>`;

const RECT = {
  titulo: R(128, 168, 1664, 88), corpo: R(128, 310, 1664, 546), numero: R(1592, 876, 200, 36), etiqueta: R(128, 122, 1664, 40), fonte: R(128, 876, 1030, 36),
  capaEtiqueta: R(128, 306, 1400, 44), capaTitulo: R(128, 366, 1664, 394), capaTraco: R(128, 780, 160, 8), capaSub: R(128, 812, 1030, 56),
  traco: R(128, 262, 96, 6),
  fimEtiqueta: R(128, 396, 1400, 44), fimTitulo: R(128, 450, 1664, 150), fimTraco: R(128, 610, 160, 8), fimSub: R(128, 642, 1200, 56),
};

const layout = (nome, tipo, formas) => `${CAB}<p:sldLayout ${XMLNS} type="${tipo}" preserve="1"><p:cSld name="${nome}">${arvore(formas)}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

// Cores do padrão: azul-marinho de fundo, dourado de destaque, azuis de apoio; verde e vermelho só para o prazo
function tema() {
  const cor = (n, v) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`;
  const solido = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const linha = (w) => `<a:ln w="${w}">${solido}</a:ln>`;
  const fonte = '<a:latin typeface="Segoe UI"/><a:ea typeface=""/><a:cs typeface=""/>';
  return `${CAB}<a:theme xmlns:a="${NS.a}" name="Mais Internet"><a:themeElements><a:clrScheme name="Mais Internet">${cor('dk1', '13213A')}${cor('lt1', 'FFFFFF')}${cor('dk2', '111C3A')}${cor('lt2', 'DEE1E6')}${cor('accent1', 'F2C230')}${cor('accent2', 'BFD3E6')}${cor('accent3', '3D5A80')}${cor('accent4', '1B2A52')}${cor('accent5', '1F7A3D')}${cor('accent6', 'B42318')}${cor('hlink', 'BFD3E6')}${cor('folHlink', 'BFD3E6')}</a:clrScheme>`
    + `<a:fontScheme name="Mais Internet"><a:majorFont>${fonte}</a:majorFont><a:minorFont>${fonte}</a:minorFont></a:fontScheme><a:fmtScheme name="Mais Internet"><a:fillStyleLst>${solido.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${linha(6350)}${linha(12700)}${linha(19050)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${solido.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}

const NUMEROS = [1, 2, 3, 4, 5];
function mestre() {
  return `${CAB}<p:sldMaster ${XMLNS}><p:cSld><p:bg><p:bgPr><a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="rId7"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:effectLst/></p:bgPr></p:bg>${arvore(
    ph(2, 'Título', 'type="title"', RECT.titulo, { corpo: LIVRE('ctr'), texto: texto('Título do slide') })
    + ph(3, 'Conteúdo', 'type="body" idx="1"', RECT.corpo, { corpo: LIVRE('t'), texto: texto('Conteúdo') })
    + ph(4, 'Número do slide', 'type="sldNum" sz="quarter" idx="4"', RECT.numero, { corpo: LIVRE('ctr'), estilo: nivel(1200, 'accent2', false, { alinhar: 'r' }), texto: numero })
  )}</p:cSld><p:clrMap bg1="dk2" tx1="lt1" bg2="dk1" tx2="lt2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>`
    + `<p:sldLayoutIdLst>${NUMEROS.map((n) => `<p:sldLayoutId id="${2147483648 + n}" r:id="rId${n}"/>`).join('')}</p:sldLayoutIdLst><p:txStyles><p:titleStyle>${nivel(3200, 'tx1', true, { fonte: '+mj-lt' })}</p:titleStyle><p:bodyStyle>${nivel(1600, 'tx2', false)}</p:bodyStyle><p:otherStyle/></p:txStyles></p:sldMaster>`;
}

function rels(lista) {
  return `${CAB}<Relationships xmlns="${NS.rel}">${lista.map(([tipo, alvo], i) => `<Relationship Id="rId${i + 1}" Type="${REL}${tipo}" Target="${alvo}"/>`).join('')}</Relationships>`;
}

const etiqueta = (r) => ph(8, 'Etiqueta', 'type="body" sz="quarter" idx="10"', r, { corpo: LIVRE('ctr'), estilo: nivel(1200, 'accent1', true, { extra: ' cap="all" spc="150"' }), texto: texto('Etiqueta') });
const abertura = (nome, tipo, r, sz) => layout(nome, tipo, etiqueta(r.etiqueta) + ph(2, 'Título', 'type="ctrTitle"', r.titulo, { corpo: LIVRE('t'), estilo: nivel(6000, 'tx1', true, { fonte: '+mj-lt', linha: 90 }), texto: texto('Título') })
  + faixa(5, r.traco) + ph(3, 'Subtítulo', 'type="subTitle" idx="1"', r.sub, { corpo: LIVRE('t'), estilo: nivel(sz, 'accent2', false), texto: texto('Subtítulo') }));

function montar(slides) {
  const comum = etiqueta(RECT.etiqueta) + ph(2, 'Título', 'type="title"', null, { texto: texto('Título do slide') }) + faixa(5, RECT.traco)
    + ph(7, 'Fonte', 'type="body" sz="quarter" idx="11"', RECT.fonte, { corpo: LIVRE('ctr'), estilo: nivel(1200, 'accent2', false), texto: texto('Fonte') }) + ph(9, 'Número do slide', 'type="sldNum" sz="quarter" idx="4"', null, { texto: numero });
  const midias = [...new Set(slides.map((s) => s.imagem).filter(Boolean))];
  const arq = {
    '[Content_Types].xml': `${CAB}<Types xmlns="${NS.ct}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/>`
      + `<Override PartName="/ppt/presentation.xml" ContentType="${CT}presentationml.presentation.main+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="${CT}theme+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${CT}presentationml.slideMaster+xml"/>`
      + `${NUMEROS.map((n) => `<Override PartName="/ppt/slideLayouts/slideLayout${n}.xml" ContentType="${CT}presentationml.slideLayout+xml"/>`).join('')}${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="${CT}presentationml.slide+xml"/>`).join('')}</Types>`,
    '_rels/.rels': rels([['officeDocument', 'ppt/presentation.xml']]),
    'ppt/presentation.xml': `${CAB}<p:presentation ${XMLNS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${L}" cy="${A}"/><p:notesSz cx="${A}" cy="${L}"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels([['slideMaster', 'slideMasters/slideMaster1.xml'], ['theme', 'theme/theme1.xml'], ...slides.map((_, i) => ['slide', `slides/slide${i + 1}.xml`])]),
    'ppt/theme/theme1.xml': tema(),
    'ppt/slideMasters/slideMaster1.xml': mestre(),
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels([...NUMEROS.map((n) => ['slideLayout', `../slideLayouts/slideLayout${n}.xml`]), ['theme', '../theme/theme1.xml'], ['image', '../media/fundo.jpg']]),
    [layoutParte('capa')]: abertura('Capa', 'title', { etiqueta: RECT.capaEtiqueta, titulo: RECT.capaTitulo, traco: RECT.capaTraco, sub: RECT.capaSub }, 1600),
    [layoutParte('conteudo')]: layout('Título e conteúdo', 'obj', comum + ph(3, 'Conteúdo', 'idx="1"', null, { texto: texto('Conteúdo') })),
    [layoutParte('titulo')]: layout('Somente título', 'titleOnly', comum),
    [layoutParte('fim')]: abertura('Encerramento', 'title', { etiqueta: RECT.fimEtiqueta, titulo: RECT.fimTitulo, traco: RECT.fimTraco, sub: RECT.fimSub }, 1600),
    [layoutParte('imagem')]: layout('Imagem inteira', 'blank', ''),
  };
  for (const m of ['fundo.jpg', ...midias]) arq[`ppt/media/${m}`] = fs.readFileSync(path.join(IMAGENS, m));
  for (const n of NUMEROS) arq[`ppt/slideLayouts/_rels/slideLayout${n}.xml.rels`] = rels([['slideMaster', '../slideMasters/slideMaster1.xml']]);
  slides.forEach((s, i) => {
    let id = 10;
    arq[`ppt/slides/slide${i + 1}.xml`] = `${CAB}<p:sld ${XMLNS}><p:cSld>${arvore(s.formas.replace(/__ID__/g, () => String(id++)))}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    arq[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = rels([['slideLayout', `../slideLayouts/slideLayout${LAYOUT[s.layout]}.xml`], ...(s.imagem ? [['image', `../media/${s.imagem}`]] : [])]);
  });
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(arq).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : [new Uint8Array(v), { level: 0 }]]))));
}

// Slides institucionais: a arte inteira, sem nada por cima
const fixos = () => FIXOS.map((f) => ({
  layout: 'imagem', imagem: f.arquivo,
  formas: `<p:pic><p:nvPicPr><p:cNvPr id="__ID__" name="${esc(f.nome)}" descr="${esc(f.descr)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${pos(R(0, 0, 1920, 1080))}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`,
}));

function modeloExemplo() {
  const topo = (e, t) => ph(6, 'Etiqueta', 'type="body" sz="quarter" idx="10"', null, { texto: texto(e) }) + ph(2, 'Título', 'type="title"', null, { texto: texto(t) })
    + ph(7, 'Fonte', 'type="body" sz="quarter" idx="11"', null, { texto: texto('Fonte: Mais System, {{periodo}}') }) + ph(3, 'Número do slide', 'type="sldNum" sz="quarter" idx="4"', null, { texto: numero });
  const bloco = (r, t) => caixa(r, [{ runs: [{ t, pt: 18 }] }], { painel: true, margem: 91440, ancora: 'ctr', alinhar: 'ctr', nome: t });
  const linha = (r, rotulo, valor) => caixa(r, [{ runs: [{ t: rotulo, pt: 12, suave: true }], depois: 2 }, { runs: [{ t: valor, pt: 16, b: true }] }], { nome: rotulo });
  const capa = (t, s) => ph(6, 'Etiqueta', 'type="body" sz="quarter" idx="10"', null, { texto: texto('Mais Internet') }) + ph(2, 'Título', 'type="ctrTitle"', null, { texto: texto(t) }) + ph(3, 'Subtítulo', 'type="subTitle" idx="1"', null, { texto: texto(s) });
  return montar([
    { layout: 'capa', formas: capa('{{titulo}}', '{{periodo}}') },
    ...fixos(),
    { layout: 'titulo', formas: topo('Resumo', '{{encerradas}} de {{total}} demandas encerradas') + bloco(RECT.corpo, '{{resumo}}') },
    { layout: 'titulo', formas: topo('Gráficos', 'Como estão as demandas') + bloco(R(128, 310, 816, 546), '{{grafico.situacao}}') + bloco(R(976, 310, 816, 546), '{{grafico.atendente}}') },
    { layout: 'titulo', formas: topo('Demandas', '{{grupo}}') + bloco(RECT.corpo, '{{lista}}') },
    { layout: 'titulo', formas: topo('Demanda {{demanda.numero}}', '{{demanda.titulo}}') + caixa(R(128, 310, 1080, 546), [{ runs: [{ t: '{{demanda.descricao}}', pt: 14 }] }], { painel: true, margem: 182880, nome: 'Descrição' })
      + [['Situação', 'situacao'], ['Atendente', 'atendente'], ['Solicitante', 'solicitante'], ['Prazo', 'prazo'], ['Entrega', 'entrega']].map(([r, c], i) => linha(R(1264, 310 + i * 110, 528, 96), r, `{{demanda.${c}}}`)).join('') },
    { layout: 'fim', formas: capa('Obrigado!', 'Gerado em {{data}}') },
  ]);
}

let padrao = null;
module.exports = { modeloPadrao: () => (padrao = padrao || montar(fixos())), modeloExemplo, layoutParte, FIXOS, RECT, R, PX };
