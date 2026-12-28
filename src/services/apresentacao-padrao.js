// Modelos que já vêm no sistema para as Apresentações, montados na hora (nenhum .pptx guardado no repositório):
// - modeloPadrao(): visual do Mais System (capa azul com o ícone, slides claros), usado quando nada foi importado;
// - modeloExemplo(): o mesmo visual, com slides de exemplo cheios de marcadores {{...}}, para baixar e adaptar.
const fs = require('fs');
const path = require('path');
const { zipSync, strToU8 } = require('fflate');
const { NS, XMLNS, CAB, REL, esc, caixa } = require('./pptx');

const POL = 914400;
const L = 12192000;
const A = 6858000;
const R = (x, y, w, h) => ({ x: x * POL, y: y * POL, w: w * POL, h: h * POL });
const CT = 'application/vnd.openxmlformats-officedocument.';

const pos = (r) => `<a:xfrm><a:off x="${Math.round(r.x)}" y="${Math.round(r.y)}"/><a:ext cx="${Math.round(r.w)}" cy="${Math.round(r.h)}"/></a:xfrm>`;
const ph = (id, nome, attr, r, { corpo = '<a:bodyPr/>', estilo = '', texto = '' } = {}) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${nome}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph ${attr}/></p:nvPr></p:nvSpPr><p:spPr>${r ? pos(r) : ''}</p:spPr><p:txBody>${corpo}<a:lstStyle>${estilo}</a:lstStyle><a:p>${texto}</a:p></p:txBody></p:sp>`;
const nivel = (sz, cor, b, fonte = '+mn-lt') => `<a:lvl1pPr marL="0" indent="0" algn="l"><a:buNone/><a:defRPr sz="${sz}" b="${b ? 1 : 0}"><a:solidFill><a:schemeClr val="${cor}"/></a:solidFill><a:latin typeface="${fonte}"/></a:defRPr></a:lvl1pPr>`;
const icone = (id, r) => `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Ícone" descr="Ícone da Mais Internet"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr userDrawn="1"/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${pos(r)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
const arvore = (formas) => `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${formas}</p:spTree>`;
const fundo = (cor) => `<p:bg><p:bgPr><a:solidFill><a:schemeClr val="${cor}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`;
const texto = (t) => `<a:r><a:rPr lang="pt-BR"/><a:t>${esc(t)}</a:t></a:r>`;
const numero = '<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="pt-BR"/><a:t>‹nº›</a:t></a:fld>';

const TITULO = R(0.6, 0.4, 10.9, 0.95);
const CORPO = R(0.6, 1.6, 12.13, 5.15);
const NUMERO = R(11.73, 6.92, 1, 0.35);

function layout(nome, tipo, formas, { bg = '', id = 'obj' } = {}) {
  return `${CAB}<p:sldLayout ${XMLNS} type="${tipo || id}" preserve="1"><p:cSld name="${nome}">${bg}${arvore(formas)}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
}

function tema() {
  const cor = (n, v) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`;
  const solido = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const linha = (w) => `<a:ln w="${w}">${solido}</a:ln>`;
  const fonte = '<a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/>';
  return `${CAB}<a:theme xmlns:a="${NS.a}" name="Mais System"><a:themeElements><a:clrScheme name="Mais System">${cor('dk1', '1F2933')}${cor('lt1', 'FFFFFF')}${cor('dk2', '0A2E5C')}${cor('lt2', 'EAF1FA')}${cor('accent1', '1565C0')}${cor('accent2', 'F2B705')}${cor('accent3', '2E7D32')}${cor('accent4', 'C62828')}${cor('accent5', '00838F')}${cor('accent6', '546E7A')}${cor('hlink', '1565C0')}${cor('folHlink', '546E7A')}</a:clrScheme>`
    + `<a:fontScheme name="Mais System"><a:majorFont>${fonte}</a:majorFont><a:minorFont>${fonte}</a:minorFont></a:fontScheme><a:fmtScheme name="Mais System"><a:fillStyleLst>${solido.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${linha(6350)}${linha(12700)}${linha(19050)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${solido.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}

function mestre() {
  const estilo = (n, sz, cor, b) => `<p:${n}>${nivel(sz, cor, b, b ? '+mj-lt' : '+mn-lt')}</p:${n}>`;
  return `${CAB}<p:sldMaster ${XMLNS}><p:cSld>${fundo('bg1')}${arvore(
    ph(2, 'Título', 'type="title"', TITULO, { corpo: '<a:bodyPr lIns="0" rIns="0" anchor="ctr"><a:normAutofit/></a:bodyPr>', texto: texto('Título do slide') })
    + ph(3, 'Conteúdo', 'type="body" idx="1"', CORPO, { corpo: '<a:bodyPr lIns="0" rIns="0"><a:normAutofit/></a:bodyPr>', texto: texto('Conteúdo') })
    + ph(4, 'Número do slide', 'type="sldNum" sz="quarter" idx="4"', NUMERO, { corpo: '<a:bodyPr rIns="0" anchor="ctr"/>', estilo: '<a:lvl1pPr algn="r"><a:defRPr sz="1100"><a:solidFill><a:schemeClr val="accent6"/></a:solidFill></a:defRPr></a:lvl1pPr>', texto: numero })
  )}</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>`
    + `<p:sldLayoutIdLst>${[1, 2, 3].map((n) => `<p:sldLayoutId id="${2147483648 + n}" r:id="rId${n}"/>`).join('')}</p:sldLayoutIdLst><p:txStyles>${estilo('titleStyle', 3200, 'tx2', true)}${estilo('bodyStyle', 1800, 'tx1', false)}<p:otherStyle/></p:txStyles></p:sldMaster>`;
}

function rels(lista) {
  return `${CAB}<Relationships xmlns="${NS.rel}">${lista.map(([tipo, alvo], i) => `<Relationship Id="rId${i + 1}" Type="${REL}${tipo}" Target="${alvo}"/>`).join('')}</Relationships>`;
}

function montar(slides) {
  const numeroLayout = ph(9, 'Número do slide', 'type="sldNum" sz="quarter" idx="4"', null, { texto: numero });
  const arq = {
    '[Content_Types].xml': `${CAB}<Types xmlns="${NS.ct}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>`
      + `<Override PartName="/ppt/presentation.xml" ContentType="${CT}presentationml.presentation.main+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="${CT}theme+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${CT}presentationml.slideMaster+xml"/>`
      + `${[1, 2, 3].map((n) => `<Override PartName="/ppt/slideLayouts/slideLayout${n}.xml" ContentType="${CT}presentationml.slideLayout+xml"/>`).join('')}${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="${CT}presentationml.slide+xml"/>`).join('')}</Types>`,
    '_rels/.rels': rels([['officeDocument', 'ppt/presentation.xml']]),
    'ppt/presentation.xml': `${CAB}<p:presentation ${XMLNS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>${slides.length ? `<p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('')}</p:sldIdLst>` : ''}<p:sldSz cx="${L}" cy="${A}"/><p:notesSz cx="${A}" cy="${L}"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels([['slideMaster', 'slideMasters/slideMaster1.xml'], ['theme', 'theme/theme1.xml'], ...slides.map((_, i) => ['slide', `slides/slide${i + 1}.xml`])]),
    'ppt/theme/theme1.xml': tema(),
    'ppt/slideMasters/slideMaster1.xml': mestre(),
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels([...[1, 2, 3].map((n) => ['slideLayout', `../slideLayouts/slideLayout${n}.xml`]), ['theme', '../theme/theme1.xml']]),
    'ppt/slideLayouts/slideLayout1.xml': layout('Capa', 'title',
      ph(2, 'Título', 'type="ctrTitle"', R(0.9, 2.1, 7.7, 2), { corpo: '<a:bodyPr lIns="0" rIns="0" anchor="b"><a:normAutofit/></a:bodyPr>', estilo: nivel(4400, 'bg1', true, '+mj-lt'), texto: texto('Título da apresentação') })
      + ph(3, 'Subtítulo', 'type="subTitle" idx="1"', R(0.9, 4.3, 7.7, 1.2), { corpo: '<a:bodyPr lIns="0" rIns="0"><a:normAutofit/></a:bodyPr>', estilo: nivel(2000, 'bg2'), texto: texto('Subtítulo') })
      + icone(4, R(9.3, 2.1, 3.04, 3)), { bg: fundo('tx2') }),
    'ppt/slideLayouts/slideLayout2.xml': layout('Título e conteúdo', 'obj',
      ph(2, 'Título', 'type="title"', null, { texto: texto('Título do slide') }) + ph(3, 'Conteúdo', 'idx="1"', null, { texto: texto('Conteúdo') }) + icone(4, R(12.1, 0.55, 0.63, 0.62)) + numeroLayout),
    'ppt/slideLayouts/slideLayout3.xml': layout('Somente título', 'titleOnly',
      ph(2, 'Título', 'type="title"', null, { texto: texto('Título do slide') }) + icone(4, R(12.1, 0.55, 0.63, 0.62)) + numeroLayout),
    'ppt/media/icone.png': fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'img', 'icone.png')),
  };
  for (const n of [1, 2, 3]) arq[`ppt/slideLayouts/_rels/slideLayout${n}.xml.rels`] = rels([['slideMaster', '../slideMasters/slideMaster1.xml'], ['image', '../media/icone.png']]);
  slides.forEach((s, i) => {
    arq[`ppt/slides/slide${i + 1}.xml`] = `${CAB}<p:sld ${XMLNS}><p:cSld>${arvore(s.formas.replace(/__ID__/g, (() => { let id = 10; return () => String(id++); })()))}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    arq[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = rels([['slideLayout', `../slideLayouts/slideLayout${s.layout}.xml`]]);
  });
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(arq).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : new Uint8Array(v)]))));
}

function modeloExemplo() {
  const titulo = (t) => ph(2, 'Título', 'type="title"', null, { texto: texto(t) });
  const num = ph(3, 'Número do slide', 'type="sldNum" sz="quarter" idx="4"', null, { texto: numero });
  const bloco = (r, t) => caixa(r, [{ runs: [{ t, pt: 18 }] }], { painel: true, margem: 91440, ancora: 'ctr', alinhar: 'ctr', nome: t });
  const linha = (r, rotulo, valor) => caixa(r, [{ runs: [{ t: rotulo, pt: 12, suave: true }], depois: 2 }, { runs: [{ t: valor, pt: 18, b: true }] }], { nome: rotulo });
  const capa = (t, s) => ph(2, 'Título', 'type="ctrTitle"', null, { texto: texto(t) }) + ph(3, 'Subtítulo', 'type="subTitle" idx="1"', null, { texto: texto(s) });
  return montar([
    { layout: 1, formas: capa('{{titulo}}', '{{periodo}}') },
    { layout: 3, formas: titulo('Resumo: {{encerradas}} de {{total}} demandas encerradas') + num + bloco(CORPO, '{{resumo}}') },
    { layout: 3, formas: titulo('Como estão as demandas') + num + bloco(R(0.6, 1.6, 5.9, 5.15), '{{grafico.situacao}}') + bloco(R(6.83, 1.6, 5.9, 5.15), '{{grafico.atendente}}') },
    { layout: 3, formas: titulo('{{grupo}}') + num + bloco(CORPO, '{{lista}}') },
    { layout: 3, formas: titulo('#{{demanda.numero}} {{demanda.titulo}}') + num + caixa(R(0.6, 1.6, 7.6, 5.15), [{ runs: [{ t: '{{demanda.descricao}}', pt: 16 }] }], { painel: true, margem: 182880, nome: 'Descrição' })
      + linha(R(8.6, 1.6, 4.13, 0.8), 'Situação', '{{demanda.situacao}}') + linha(R(8.6, 2.6, 4.13, 0.8), 'Atendente', '{{demanda.atendente}}') + linha(R(8.6, 3.6, 4.13, 0.8), 'Solicitante', '{{demanda.solicitante}}')
      + linha(R(8.6, 4.6, 4.13, 0.8), 'Prazo', '{{demanda.prazo}}') + linha(R(8.6, 5.6, 4.13, 0.8), 'Entrega', '{{demanda.entrega}}') },
    { layout: 1, formas: capa('Obrigado!', 'Gerado em {{data}}') },
  ]);
}

let padrao = null;
module.exports = { modeloPadrao: () => (padrao = padrao || montar([])), modeloExemplo };
