// Apresentações salvas: o que o editor grava (/apresentacoes/:id/editar) e o que o link público mostra.
// - Cada uma é só de quem criou: toda consulta usa usuario_id (nem o admin vê as dos outros).
// - dados = foto dos números e das demandas quando foram lidos, com o recorte que a pessoa via; só muda em Atualizar dados.
// - O link público (token) só abre ligado, com quem criou ativo, e entrega os slides visíveis já desenhados: nunca os dados
//   guardados, os slides ocultos nem as fotos que não estão num slide visível.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../db');
const mais = require('./apresentacao-mais');
const I = require('./apresentacao-itens');
const { pintar } = require('./apresentacao-web');
const { modeloPadrao } = require('./apresentacao-padrao');
const { grupos } = require('./apresentacao-texto');
const { GRAFICOS, graficoDoBloco } = require('./apresentacao-painel');
const C = require('./apresentacao-comparar');
const { caminhoArquivo } = require('./anexos');

const MAX_POR_PESSOA = 100;
const MAX_PASTAS = 50;
const MAX_FOTOS = 100;
const MAX_LINHAS = 300;
const novoToken = () => crypto.randomBytes(18).toString('base64url');
const erro = (msg) => Object.assign(new Error(msg), { erroValidacao: true });
const titulo = (t) => (typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, 120) : '');

// Só o que os slides usam (os totais já estão calculados sobre todas as demandas)
function congelar(d) {
  const linha = ({ id, numero, titulo: t, descricao, solicitante, equipesolicitante, equipe, atendente, situacao, etapa, encerrada, entrega, prioridade, tipo, categoria, abertura, prazo, encerramento, andamento }) => ({
    id, numero, titulo: t, descricao: descricao.slice(0, 900), solicitante, equipesolicitante, equipe, atendente, situacao, etapa, encerrada, entrega, prioridade, tipo, categoria, abertura, prazo, encerramento, andamento: andamento.slice(0, 600),
  });
  const base = (x) => ({ linhas: x.linhas.slice(0, MAX_LINHAS).map(linha), resumo: x.resumo, extras: x.extras });
  return { titulo: d.titulo, periodo: d.periodo, contagem: d.contagem, equipe: d.equipe, autor: d.autor, data: d.data, ...base(d), graficos: d.graficos, painel: d.painel, pendentes: base(d.pendentes) };
}

// As apresentações da pessoa, com a capa desenhada (miniatura da tela inicial), e as pastas
async function listar(usuario) {
  const [{ rows }, { rows: pastas }] = await Promise.all([
    db.query(`SELECT id, titulo, publico, token, pasta_id, atualizado_em, slides->0 AS primeiro, dados->>'periodo' AS periodo, dados->>'equipe' AS equipe, dados->>'titulo' AS da_capa, jsonb_array_length(slides) AS slides
       FROM apresentacoes WHERE usuario_id = $1 ORDER BY atualizado_em DESC`, [usuario.id]),
    db.query('SELECT id, nome FROM apresentacao_pastas WHERE usuario_id = $1 ORDER BY lower(nome), id', [usuario.id]),
  ]);
  const salvas = rows.map(({ primeiro, equipe, da_capa: daCapa, ...a }) => {
    const d = { titulo: daCapa || a.titulo, periodo: a.periodo || '', equipe: equipe || '', painel: {}, pendentes: {} };
    const [x] = mais.expandir(d, [I.normalizar(primeiro && primeiro.tipo === 'capa' ? primeiro : { tipo: 'capa' })]);
    return { ...a, capa: pintar(d)({ ...x.paginas[0], numero: null }) };
  });
  return { salvas, pastas: pastas.map((p) => ({ ...p, n: rows.filter((a) => a.pasta_id === p.id).length })) };
}

// ---------- Pastas ----------

const nomePasta = (t) => {
  const nome = typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  if (!nome) throw erro('Dê um nome para a pasta.');
  return nome;
};
async function criarPasta(usuario, nome) {
  const limpo = nomePasta(nome);
  const { rows: [q] } = await db.query('SELECT count(*)::int AS n FROM apresentacao_pastas WHERE usuario_id = $1', [usuario.id]);
  if (q.n >= MAX_PASTAS) throw erro(`Você já tem ${MAX_PASTAS} pastas. Exclua uma que não usa mais.`);
  const { rows: [p] } = await db.query('INSERT INTO apresentacao_pastas (usuario_id, nome) VALUES ($1, $2) RETURNING id, nome', [usuario.id, limpo]);
  return p;
}
async function renomearPasta(usuario, id, nome) {
  const { rows: [p] } = await db.query('UPDATE apresentacao_pastas SET nome = $1 WHERE id = $2 AND usuario_id = $3 RETURNING id, nome', [nomePasta(nome), id, usuario.id]);
  return p || null;
}
// As apresentações da pasta não são excluídas: ficam fora de pasta
async function excluirPasta(usuario, id) {
  const { rows: [p] } = await db.query('DELETE FROM apresentacao_pastas WHERE id = $1 AND usuario_id = $2 RETURNING nome', [id, usuario.id]);
  return p || null;
}
// pasta vazia = tira da pasta. Devolve false se a pasta não é da pessoa
async function mover(a, pasta) {
  const { rowCount } = await db.query('UPDATE apresentacoes a SET pasta_id = $1 WHERE a.id = $2 AND ($1::int IS NULL OR EXISTS (SELECT 1 FROM apresentacao_pastas p WHERE p.id = $1 AND p.usuario_id = a.usuario_id))', [pasta, a.id]);
  return rowCount > 0;
}

// titulo = o nome que a pessoa dá, para achar a apresentação; o título da capa vem dos dados (ou do que ela escrever no slide)
const nomeAutomatico = (d) => titulo(`${d.titulo} · ${d.periodo}`);
async function criar(usuario, { nome, d, filtros, opcoes, pasta = null }) {
  const { rows: [q] } = await db.query('SELECT count(*)::int AS n FROM apresentacoes WHERE usuario_id = $1', [usuario.id]);
  if (q.n >= MAX_POR_PESSOA) throw erro(`Você já tem ${MAX_POR_PESSOA} apresentações. Exclua uma que não usa mais.`);
  const { itens } = mais.roteiro(d, opcoes);
  const { rows: [a] } = await db.query(
    'INSERT INTO apresentacoes (usuario_id, titulo, slides, filtros, dados, token) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
    [usuario.id, titulo(nome) || nomeAutomatico(d), JSON.stringify(itens), JSON.stringify(filtros), JSON.stringify(congelar(d)), novoToken()]);
  if (pasta) await mover(a, pasta);
  return a.id;
}

// Linha do banco -> pronta para desenhar. base = começo do endereço das fotos
async function abrir(a, base) {
  if (!a) return null;
  const { rows } = await db.query('SELECT id, arquivo, mime, largura, altura FROM apresentacao_fotos WHERE apresentacao_id = $1', [a.id]);
  const itens = I.normalizarLista(a.slides);
  return { ...a, itens, d: a.dados, fotos: new Map(rows.map((f) => [f.id, { ...f, url: `${base}/foto/${f.id}` }])) };
}
async function minha(usuario, id) {
  if (!id) return null;
  const { rows: [a] } = await db.query('SELECT * FROM apresentacoes WHERE id = $1 AND usuario_id = $2', [id, usuario.id]);
  return abrir(a, `/apresentacoes/${id}`);
}
async function porToken(token) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token || '')) return null;
  const { rows: [a] } = await db.query(
    'SELECT a.* FROM apresentacoes a JOIN usuarios u ON u.id = a.usuario_id WHERE a.token = $1 AND a.publico AND u.ativo AND u.excluido_em IS NULL', [token]);
  return abrir(a, `/apresentacao/${token}`);
}

const fotoDe = (a) => (id) => a.fotos.get(id) || null;
const paginas = (a) => mais.visiveis(mais.expandir(a.d, a.itens, fotoDe(a)));

// Slides para o editor: { id: { h, paginas, auto, fora, vazio } }. conhecidos = { id: h } do que o navegador já tem
// (esses voltam sem o desenho, para a resposta ser pequena)
function paraEditor(a, conhecidos = {}) {
  const pinta = pintar(a.d, { fotos: fotoDe(a), edita: true });
  return Object.fromEntries(mais.expandir(a.d, a.itens, fotoDe(a)).map((x) => {
    // Sem dados (ou tudo vazio): o slide de blocos aparece com os espaços por preencher; os outros, com o aviso da tela
    const mostrar = x.paginas.length || x.item.tipo !== 'blocos' ? x.paginas : [{ tipo: 'blocos', layout: x.item.layout, blocos: x.item.blocos, etiqueta: x.item.parte || 'Mais Internet', noSlide: x.item.titulo || I.tituloBlocos(x.item), trocas: x.item.trocas }];
    const html = mostrar.map(pinta);
    const h = crypto.createHash('sha1').update(html.join('\n')).digest('base64url').slice(0, 12);
    const r = { h, auto: x.auto || (x.item.tipo === 'blocos' ? I.tituloBlocos(x.item) : ''), fora: x.fora, vazio: x.vazio, n: html.length };
    if (conhecidos[x.item.id] !== h) r.paginas = html;
    return [x.item.id, r];
  }));
}
// Slides para apresentar (link público e botão Apresentar): [{ titulo, html }]
function paraApresentar(a) {
  const pinta = pintar(a.d, { fotos: fotoDe(a) });
  return paginas(a).map((p) => ({ titulo: p.titulo, html: pinta(p) }));
}

// A galeria do botão Adicionar slide, com cada modelo desenhado com os dados da apresentação
function galeria(a) {
  const pinta = pintar(a.d, { fotos: fotoDe(a), edita: true });
  return I.modelos(a.d).map((g) => ({
    nome: g.nome, modelos: g.modelos.map(({ nome, item }) => {
      const [x] = mais.expandir(a.d, [{ ...item, parte: '' }]);
      // A pauta depende dos outros slides: a prévia usa as partes que já existem
      const p = item.tipo === 'pauta' ? { tipo: 'pauta', etiqueta: 'Pauta', noSlide: 'O que vamos apresentar', partes: [...new Set(a.itens.map((i) => i.parte).filter(Boolean))].slice(0, 8) }
        : x.paginas[0] || (item.tipo === 'blocos' ? { tipo: 'blocos', layout: item.layout, blocos: item.blocos, etiqueta: 'Mais Internet', noSlide: item.titulo || I.tituloBlocos(item) } : null);
      return { nome, item, html: p ? pinta({ ...p, numero: null }) : null };
    }),
  }));
}

// Grava os slides e o título. Devolve null se a apresentação mudou em outra aba
async function salvar(a, { titulo: t, slides, versao }) {
  if (Array.isArray(slides) && slides.length > I.LIMITES.slides) throw erro(`Cada apresentação pode ter até ${I.LIMITES.slides} slides. Exclua alguns.`);
  const itens = I.normalizarLista(slides);
  if (!itens.length) throw erro('A apresentação precisa ter pelo menos um slide.');
  for (const i of itens) if (i.tipo === 'blocos') i.blocos.forEach((b) => { if (b.foto && !a.fotos.has(b.foto)) b.foto = null; });
  const novo = titulo(t) || a.titulo;
  const { rows: [r] } = await db.query(
    'UPDATE apresentacoes SET titulo = $1, slides = $2, versao = versao + 1, atualizado_em = now() WHERE id = $3 AND versao = $4 RETURNING versao',
    [novo, JSON.stringify(itens), a.id, Number(versao) || 0]);
  return r ? { ...a, itens, titulo: novo, versao: r.versao } : null;
}

// Lê os números de novo (mesmo filtro ou outro período). As partes com o nome do período acompanham a mudança
async function atualizarDados(a, { d, filtros }) {
  const antes = mais.nomesPartes(a.d);
  const depois = mais.nomesPartes(d);
  const troca = new Map(Object.keys(antes).filter((k) => antes[k] && depois[k]).map((k) => [antes[k], depois[k]]));
  const itens = a.itens.map((i) => (troca.has(i.parte) ? { ...i, parte: troca.get(i.parte) } : i));
  await db.query('UPDATE apresentacoes SET dados = $1, filtros = $2, slides = $3, titulo = $5, dados_em = now(), versao = versao + 1, atualizado_em = now() WHERE id = $4',
    [JSON.stringify(congelar(d)), JSON.stringify(filtros), JSON.stringify(itens), a.id, a.titulo === nomeAutomatico(a.d) ? nomeAutomatico(d) : a.titulo]); // o nome automático acompanha o período
}

async function renomear(a, nome) {
  const novo = titulo(nome);
  if (!novo) throw erro('Dê um nome para a apresentação.');
  await db.query('UPDATE apresentacoes SET titulo = $1, versao = versao + 1 WHERE id = $2', [novo, a.id]);
  return novo;
}

// acao: 'ligar', 'desligar' ou 'novo' (endereço novo; o antigo para de funcionar)
async function link(a, acao) {
  const { rows: [r] } = await db.query('UPDATE apresentacoes SET publico = $1, token = $2 WHERE id = $3 RETURNING publico, token',
    [acao === 'desligar' ? false : acao === 'ligar' ? true : a.publico, acao === 'novo' ? novoToken() : a.token, a.id]);
  return r;
}

async function excluir(a) {
  await db.query('DELETE FROM apresentacoes WHERE id = $1', [a.id]);
  for (const f of a.fotos.values()) fs.unlink(caminhoArquivo(f.arquivo), () => {});
}

// ---------- Fotos ----------

// Largura e altura lidas do próprio arquivo (JPG ou PNG); null = não deu para ler
function medidas(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { largura: b.readUInt32BE(16), altura: b.readUInt32BE(20) };
  if (b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return null;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) { i += 1; continue; }
    const m = b[i + 1];
    if (m === 0xff || m === 0x01 || (m >= 0xd0 && m <= 0xd8)) { i += m === 0xff ? 1 : 2; continue; }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { altura: b.readUInt16BE(i + 5), largura: b.readUInt16BE(i + 7) };
    if (m === 0xda || m === 0xd9) return null;
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

// Grava fotos já validadas (arquivos do multer) e devolve [{ id, url }]
async function gravarFotos(a, arquivos) {
  if (!arquivos.length) throw erro('Escolha uma foto.');
  if (a.fotos.size + arquivos.length > MAX_FOTOS) throw erro(`Cada apresentação guarda até ${MAX_FOTOS} fotos.`);
  const novas = arquivos.map((f) => {
    const m = ['image/jpeg', 'image/png'].includes(f.mimetype) ? medidas(fs.readFileSync(f.path)) : null;
    if (!m || !m.largura || !m.altura) throw erro(`"${Buffer.from(f.originalname, 'latin1').toString('utf8')}" não pôde ser lida. Use uma foto JPG ou PNG.`);
    return { f, ...m };
  });
  return db.transacao(async (client) => {
    const r = [];
    for (const { f, largura, altura } of novas) {
      const { rows: [x] } = await client.query(
        'INSERT INTO apresentacao_fotos (apresentacao_id, arquivo, mime, largura, altura, tamanho) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
        [a.id, path.basename(f.path), f.mimetype, largura, altura, f.size]);
      r.push({ id: x.id, url: `/apresentacoes/${a.id}/foto/${x.id}` });
      f.aproveitado = true;
    }
    return r;
  });
}
// Fotos que saíram dos slides há mais de um dia (antes disso, o Desfazer ainda pode trazer de volta)
async function limparFotos(a) {
  const usadas = [...I.fotosDe(a.itens)];
  const { rows } = await db.query("DELETE FROM apresentacao_fotos WHERE apresentacao_id = $1 AND NOT id = ANY($2::int[]) AND criado_em < now() - interval '1 day' RETURNING arquivo", [a.id, usadas]);
  for (const r of rows) fs.unlink(caminhoArquivo(r.arquivo), () => {});
}
// Foto que o link público pode entregar: só a de um slide que aparece
function fotoPublica(a, id) {
  const itens = mais.expandir(a.d, a.itens, fotoDe(a)).filter((x) => !x.fora).map((x) => x.item);
  return I.fotosDe(itens).has(id) ? a.fotos.get(id) || null : null;
}

// ---------- PowerPoint ----------

async function pptx(a) {
  const slides = paginas(a);
  if (!slides.length) throw erro('Nenhum slide para baixar: todos estão ocultos ou sem dados.');
  const usadas = I.fotosDe(slides.map((s) => ({ tipo: s.tipo, blocos: s.blocos || [] })));
  const fotos = new Map();
  for (const id of usadas) {
    const f = a.fotos.get(id);
    if (f) fotos.set(id, { ...f, buffer: await fs.promises.readFile(caminhoArquivo(f.arquivo)) });
  }
  return mais.gerar(modeloPadrao(), a.d, { slides }, fotos);
}

// ---------- O que o editor precisa saber ----------

function opcoesEditor(a) {
  const nomes = (o) => Object.entries(o).map(([id, x]) => ({ id, nome: x.nome || x }));
  const { d } = a;
  const vistas = new Set();
  return {
    limites: I.LIMITES, tipos: I.TIPOS, blocos: nomes(I.BLOCOS), numeros: nomes(I.NUMEROS), listas: nomes(I.LISTAS), layouts: Object.entries(I.LAYOUTS).map(([id, l]) => ({ id, nome: l.nome, caixas: l.caixas })),
    graficos: nomes(GRAFICOS).map((g) => ({ ...g, tem: !!graficoDoBloco(d, g.id) })), quebras: I.QUEBRAS.map((id) => ({ id, nome: GRAFICOS[`quebra:${id}`].replace('Entregas por', 'Por'), tem: d.painel.quebras.some((q) => q.chave === id) })),
    barras: I.CAMPOS_BARRAS.map((id) => ({ id, nome: GRAFICOS[id].replace('Demandas por', 'Por') })),
    por: I.POR.map((id) => ({ id, nome: { situacao: 'Situação', atendente: 'Atendente', tipo: 'Tipo de solicitação', solicitante: 'Solicitante', equipe: 'Equipe', nenhum: 'Não separar' }[id], grupos: id === 'nenhum' ? [] : grupos(d, id, MAX_LINHAS).map((g) => g.nome) })),
    comparar: C.opcoes(d),
    demandas: [...d.linhas, ...d.pendentes.linhas].filter((l) => !vistas.has(l.id) && vistas.add(l.id)).map((l) => ({ id: l.id, nome: l.titulo, valores: [l.numero, l.atendente, l.situacao] })),
  };
}

module.exports = { MAX_FOTOS, congelar, listar, criarPasta, renomearPasta, excluirPasta, mover, renomear, criar, minha, porToken, paraEditor, paraApresentar, galeria, salvar, atualizarDados, link, excluir, medidas, gravarFotos, limparFotos, fotoPublica, pptx, opcoesEditor };
