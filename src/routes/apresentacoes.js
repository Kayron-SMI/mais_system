// Apresentações (função Apresentações): escolhe o filtro e o modelo, vê os slides que vão sair e baixa o .pptx, ou cria uma
// apresentação para editar (slides, fotos e textos), apresentar no navegador e compartilhar por um link público.
// As demandas são as mesmas que a pessoa vê em Demandas da equipe (mesmo recorte de equipes).
const express = require('express');
const multer = require('multer');
const A = require('../services/apresentacoes');
const S = require('../services/apresentacoes-salvas');
const { DIAS_A_VENCER, opcoesFiltrosLista, listarEquipe, listarTiposAndamento, lerPeriodo, equipesDaLista, equipeEscolhida } = require('../services/demandas');
const { inteiro, texto, vePainel, escopoPainel, fmtData, hoje } = require('../helpers');
const { linkPublico } = require('../services/formularios');
const { validarImagens, caminhoArquivo } = require('../services/anexos');
const { negar } = require('../middleware/auth');

const router = express.Router();
router.use((req, res, next) => (vePainel(req.usuario) ? next() : negar(res)));
router.use(express.json({ limit: '1mb' }));

const STATUS = { todas: 'Todas', abertas: 'Em aberto', encerradas: 'Encerradas', vencidas: 'Prazo vencido', a_vencer: `A vencer (próximos ${DIAS_A_VENCER} dias)`, entregues_atraso: 'Entregues em atraso' };
const BASES = { abertura: 'Abertas no período', conclusao: 'Encerradas no período', prazo: 'Com prazo no período' };
const CONTAGEM = { abertura: 'Demandas abertas', conclusao: 'Demandas encerradas', prazo: 'Demandas com prazo' };
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

// Opções de período: os últimos 13 meses, os dois últimos anos, tudo ou datas escolhidas
function periodos(dataHoje) {
  const [ano, mes] = dataHoje.split('-').map(Number);
  const meses = Array.from({ length: 13 }, (_, i) => {
    const d = new Date(Date.UTC(ano, mes - 1 - i, 1));
    return { valor: `mes:${d.toISOString().slice(0, 7)}`, nome: `${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}` };
  });
  return { meses, anos: [ano, ano - 1].map((a) => ({ valor: `ano:${a}`, nome: String(a) })) };
}
function lerPeriodoTela(q, dataHoje) {
  let valor = texto(q.periodo);
  let de = '';
  let ate = '';
  let nome = '';
  const m = /^mes:(\d{4})-(0[1-9]|1[0-2])$/.exec(valor);
  const a = /^ano:(\d{4})$/.exec(valor);
  const doMes = (ano, mes) => { de = `${ano}-${mes}-01`; ate = new Date(Date.UTC(Number(ano), Number(mes), 0)).toISOString().slice(0, 10); nome = `${MESES[Number(mes) - 1]} de ${ano}`; };
  if (m) doMes(m[1], m[2]);
  else if (a) { de = `${a[1]}-01-01`; ate = `${a[1]}-12-31`; nome = a[1]; }
  else if (valor === 'todo') nome = 'todo o período';
  else if (valor === 'datas') {
    const p = lerPeriodo({ abertura_de: q.de, abertura_ate: q.ate });
    de = p.abertura_de; ate = p.abertura_ate;
    nome = de && ate ? `${fmtData(de)} a ${fmtData(ate)}` : de ? `desde ${fmtData(de)}` : ate ? `até ${fmtData(ate)}` : 'todo o período';
  } else { valor = `mes:${dataHoje.slice(0, 7)}`; doMes(...dataHoje.split('-')); }
  return { valor, de, ate, nome };
}

// Lê a tela inteira (filtro, modelo e conteúdo) e monta os dados e o plano dos slides
async function preparar(usuario, q) {
  const dataHoje = hoje();
  const { equipes, todas } = await equipesDaLista(usuario);
  const equipeId = equipeEscolhida(equipes, q.equipe);
  const escopo = escopoPainel(equipes, equipeId);
  const recorte = todas && !equipeId ? { todas: true } : { escopo };
  const [opcoes, atendentes, tipos, modelos] = await Promise.all([
    opcoesFiltrosLista(recorte), listarEquipe([...escopo.atende, ...escopo.supervisiona]), listarTiposAndamento(), A.listarModelos(usuario),
  ]);
  const periodo = lerPeriodoTela(q, dataHoje);
  const base = BASES[texto(q.base)] ? texto(q.base) : 'abertura';
  const daLista = (lista, v) => lista.find((x) => String(x.id) === texto(v)) || null;
  const resp = texto(q.responsavel) === 'sem' ? { id: 'sem', nome: 'Sem atendente' } : daLista(atendentes, q.responsavel);
  const andamento = daLista(tipos, q.status);
  const status = andamento ? String(andamento.id) : STATUS[texto(q.status)] ? texto(q.status) : 'todas';
  const tipo = daLista(opcoes.tipos, q.tipo);
  const categoria = daLista(opcoes.categorias.filter((c) => !tipo || c.tipo_id === tipo.id), q.categoria);
  const solicitante = daLista(opcoes.solicitantes, q.solicitante);
  const equipe = equipeId ? equipes.find((e) => e.id === equipeId).nome : todas ? 'Todas as equipes' : equipes.length <= 3 ? equipes.map((e) => e.nome).join(', ') : `${equipes.length} equipes`;
  const enviado = !!q.f; // sem o formulário, valem as marcações padrão
  const marcado = (n, padrao) => (enviado ? q[n] === '1' : padrao);
  const modelo = modelos.find((m) => m.id === inteiro(q.modelo)) || modelos[0];
  const filtros = {
    periodo: periodo.valor, de: periodo.valor === 'datas' ? periodo.de : '', ate: periodo.valor === 'datas' ? periodo.ate : '', base, equipe: equipeId, responsavel: resp ? String(resp.id) : '', status,
    tipo: tipo ? String(tipo.id) : '', categoria: categoria ? String(categoria.id) : '', solicitante: solicitante ? String(solicitante.id) : '',
    modelo: modelo.id, titulo: texto(q.titulo).slice(0, 120), agrupar: Object.prototype.hasOwnProperty.call(A.AGRUPAR, texto(q.agrupar)) ? texto(q.agrupar) : 'situacao',
    resumo: marcado('resumo', true), graficos: marcado('graficos', true), lista: marcado('lista', true), fichas: marcado('fichas', false),
  };
  const contexto = {
    titulo: filtros.titulo || `${modelo.padrao && ['todas', 'encerradas', 'entregues_atraso'].includes(status) ? 'Entregas' : 'Demandas'} – ${resp ? resp.nome : equipe}`, periodo: periodo.nome, contagem: CONTAGEM[base], equipe, atendente: resp ? resp.nome : 'Todos', autor: usuario.nome,
    filtros: [`${BASES[base]}: ${periodo.nome}`, `Equipe: ${equipe}`, resp && `Atendente: ${resp.nome}`, status !== 'todas' && `Situação: ${andamento ? andamento.nome : STATUS[status]}`,
      tipo && `Tipo: ${tipo.nome}`, categoria && `Categoria: ${categoria.nome}`, solicitante && `Solicitante: ${solicitante.nome}`].filter(Boolean).join(' · '),
  };
  const daLinha = { ...recorte, status, responsavel: resp ? String(resp.id) : 'todos', tipo: filtros.tipo, categoria: filtros.categoria, solicitante: filtros.solicitante };
  // Pendentes: todas as em aberto agora, com os mesmos filtros, sem o período (como "Em aberto agora" dos Dashboards)
  const semAbertas = ['encerradas', 'entregues_atraso'].includes(status);
  const [d, pendentes, painel] = await Promise.all([
    A.dados({ ...daLinha, ordem: 'prazo', periodo: lerPeriodo({ [`${base}_de`]: periodo.de, [`${base}_ate`]: periodo.ate }) }, contexto),
    semAbertas ? A.preparar([], contexto) : A.dados({ ...daLinha, status: status === 'todas' ? 'abertas' : status, ordem: 'prazo' }, contexto),
    A.painel(recorte, daLinha, periodo, dataHoje),
  ]);
  Object.assign(d, { pendentes, painel });
  const plano = d.linhas.length ? A.planejar(modelo.analise, modelo.config, d, filtros) : { slides: [], avisos: [] };
  return { d, plano, modelo, modelos, filtros, equipes, todas, atendentes, tipos, opcoes, contexto, dataHoje };
}

// Tela inicial: as apresentações da pessoa, em cartões e pastas (?pasta=)
router.get('/', async (req, res) => {
  const { salvas, pastas } = await S.listar(req.usuario);
  const pasta = pastas.find((p) => p.id === inteiro(req.query.pasta)) || null;
  res.render('apresentacoes', {
    titulo: 'Apresentações', pastas, pasta, total: salvas.length,
    salvas: salvas.filter((a) => (pasta ? a.pasta_id === pasta.id : !a.pasta_id)).map((a) => ({ ...a, link: link(req, a.token) })),
  });
});

const voltarPara = (pasta) => `/apresentacoes${pasta ? `?pasta=${pasta}` : ''}`;
// Formulários das pastas: mensagem no canto e volta para a tela
const acaoPasta = (fn) => async (req, res) => {
  let destino = voltarPara(inteiro(req.body.volta));
  try {
    const r = await fn(req);
    if (!r) req.session.flash = { tipo: 'erro', msg: 'Pasta não encontrada.' };
    else { req.session.flash = { tipo: 'ok', msg: r.msg }; destino = r.destino || destino; }
  } catch (err) {
    if (!err.erroValidacao) throw err;
    req.session.flash = { tipo: 'erro', msg: err.message };
  }
  res.redirect(destino);
};
router.post('/pastas', acaoPasta(async (req) => { const p = await S.criarPasta(req.usuario, req.body.nome); return { msg: `Pasta "${p.nome}" criada.`, destino: voltarPara(p.id) }; }));
router.post('/pastas/:id', acaoPasta(async (req) => { const p = await S.renomearPasta(req.usuario, inteiro(req.params.id), req.body.nome); return p && { msg: 'Pasta renomeada.', destino: voltarPara(p.id) }; }));
router.post('/pastas/:id/excluir', acaoPasta(async (req) => { const p = await S.excluirPasta(req.usuario, inteiro(req.params.id)); return p && { msg: `Pasta "${p.nome}" excluída. As apresentações continuam aqui.`, destino: '/apresentacoes' }; }));

// Nova apresentação: filtro, modelo e o que entra
router.get('/nova', async (req, res) => {
  const p = await preparar(req.usuario, req.query);
  res.render('apresentacao-nova', {
    titulo: 'Nova apresentação', ...p, d: undefined, pasta: inteiro(req.query.pasta), nome: texto(req.query.nome).slice(0, 120), resumo: p.d.resumo, periodos: periodos(p.dataHoje), statusLista: STATUS, basesPeriodo: BASES, agrupamentos: A.AGRUPAR, rodapes: A.RODAPES, maxMb: A.MAX_MB,
    marcas: { gerais: A.MARCAS_GERAIS, blocos: A.MARCAS_BLOCO, demanda: A.MARCAS_DEMANDA }, consulta: new URLSearchParams(Object.entries(req.query).filter(([, v]) => typeof v === 'string' && v)).toString(),
  });
});

const semBarra = (s) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim(); // eslint-disable-line no-control-regex
function baixar(res, nome, buffer) {
  res.set('Cache-Control', 'no-store');
  res.attachment(`${semBarra(nome).slice(0, 120) || 'Apresentação'}.pptx`);
  res.type('application/vnd.openxmlformats-officedocument.presentationml.presentation').send(buffer);
}

router.get('/gerar', async (req, res) => {
  const { d, plano, modelo } = await preparar(req.usuario, req.query);
  if (!plano.slides.length) return res.status(422).json({ ok: false, erro: 'Nenhuma demanda com esse filtro. Mude o período ou os filtros.' });
  try {
    await A.preencherAndamentos(d, plano);
    baixar(res, `${d.titulo} - ${d.periodo}`, A.gerar(await A.arquivoDoModelo(modelo), modelo.analise, d, plano));
  } catch (err) {
    console.error('Apresentação:', err);
    res.status(422).json({ ok: false, erro: err.erroValidacao ? err.message : 'Não foi possível montar a apresentação com esse modelo. Abra o modelo no PowerPoint, salve de novo e importe outra vez, ou use o modelo padrão.' });
  }
});

// ---------- Apresentações salvas: editor, apresentar e link público ----------

const link = (req, token) => linkPublico(req, token, 'apresentacao');
// Filtro guardado com a apresentação, do jeito que a tela manda (para ler os dados de novo)
const paraGuardar = (f) => ({ f: '1', ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v === true ? '1' : v ? String(v) : ''])) });

router.post('/nova', async (req, res) => {
  const q = Object.fromEntries(new URLSearchParams(texto(req.body.consulta)));
  const { d, plano, modelo, filtros } = await preparar(req.usuario, q);
  const recusar = (msg) => { req.session.flash = { tipo: 'erro', msg }; res.redirect('/apresentacoes/nova'); };
  if (!modelo.padrao) return recusar('O editor funciona com o padrão Mais Internet. Escolha esse modelo e tente de novo.');
  if (!plano.slides.length) return recusar('Nenhuma demanda com esse filtro. Mude o período ou os filtros.');
  await A.preencherAndamentos(d);
  try {
    res.redirect(`/apresentacoes/${await S.criar(req.usuario, { nome: texto(q.nome), d, filtros: paraGuardar(filtros), opcoes: filtros, pasta: inteiro(q.pasta) })}/editar`);
  } catch (err) {
    if (!err.erroValidacao) throw err;
    recusar(err.message);
  }
});

const salva = express.Router();
router.use('/:id', async (req, res, next) => {
  if (!/^\d{1,9}$/.test(req.params.id)) return next();
  req.apres = await S.minha(req.usuario, Number(req.params.id));
  if (req.apres) return salva(req, res, next);
  if (req.method === 'POST' && req.get('x-resposta') === 'json') return res.status(404).json({ ok: false, erro: 'Esta apresentação não existe mais.' });
  res.status(404).render('erro', { titulo: 'Apresentação não encontrada', mensagem: 'Ela pode ter sido excluída, ou é de outra pessoa.' });
});
// Erro de validação vira mensagem; o resto segue para a página de erro
const comErro = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (err) {
    if (!err.erroValidacao) throw err;
    res.status(422).json({ ok: false, erro: err.message });
  }
};

salva.get('/editar', async (req, res) => {
  const a = req.apres;
  await S.limparFotos(a);
  const dataHoje = hoje();
  res.set('Cache-Control', 'no-store');
  res.render('apresentacao-editor', {
    titulo: a.titulo, telaCheia: true, a, periodos: periodos(dataHoje), filtros: a.filtros, basesPeriodo: BASES,
    dados: { id: a.id, titulo: a.titulo, versao: a.versao, slides: a.itens, desenhos: S.paraEditor(a), publico: a.publico, link: link(req, a.token), ...S.opcoesEditor(a) },
  });
});

salva.post('/slides', comErro(async (req, res) => {
  const { titulo, slides, versao, conhecidos } = req.body || {};
  const a = await S.salvar(req.apres, { titulo, slides, versao });
  if (!a) return res.status(409).json({ ok: false, erro: 'Esta apresentação foi alterada em outra aba. Recarregue a página para continuar.' });
  res.json({ ok: true, versao: a.versao, titulo: a.titulo, slides: a.itens, desenhos: S.paraEditor(a, conhecidos && typeof conhecidos === 'object' ? conhecidos : {}) });
}));
salva.get('/galeria', (req, res) => res.json({ ok: true, grupos: S.galeria(req.apres) }));

salva.post('/fotos', comErro(async (req, res) => {
  const erro = validarImagens(req);
  if (erro) return res.status(422).json({ ok: false, erro });
  res.json({ ok: true, fotos: await S.gravarFotos(req.apres, req.files || []) });
}));
function mandarFoto(res, f, cache) {
  if (!f) return res.status(404).end();
  res.set({ 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
  res.type(f.mime).sendFile(caminhoArquivo(f.arquivo), (err) => { if (err && !res.headersSent) res.status(404).end(); });
}
salva.get('/foto/:foto', (req, res) => mandarFoto(res, req.apres.fotos.get(inteiro(req.params.foto)), 'private, max-age=86400'));

// Lê os números de novo, com o mesmo filtro ou outro período
salva.post('/dados', comErro(async (req, res) => {
  const b = req.body || {};
  const { d, filtros } = await preparar(req.usuario, { ...req.apres.filtros, periodo: texto(b.periodo), de: texto(b.de), ate: texto(b.ate), base: texto(b.base) });
  if (!d.linhas.length) return res.status(422).json({ ok: false, erro: 'Nenhuma demanda nesse período. Os dados não foram alterados.' });
  await A.preencherAndamentos(d);
  await S.atualizarDados(req.apres, { d, filtros: paraGuardar(filtros) });
  res.json({ ok: true });
}));

salva.post('/link', comErro(async (req, res) => {
  const acao = texto((req.body || {}).acao);
  if (!['ligar', 'desligar', 'novo'].includes(acao)) return res.status(400).json({ ok: false, erro: 'Escolha inválida.' });
  const r = await S.link(req.apres, acao);
  res.json({ ok: true, publico: r.publico, link: link(req, r.token) });
}));

salva.get('/apresentar', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.render('apresentacao-ver', { titulo: req.apres.titulo, slides: S.paraApresentar(req.apres), voltar: `/apresentacoes/${req.apres.id}/editar` });
});
salva.get('/baixar', async (req, res) => {
  try {
    baixar(res, req.apres.titulo, await S.pptx(req.apres));
  } catch (err) {
    if (!err.erroValidacao) console.error('Apresentação:', err);
    res.status(422).json({ ok: false, erro: err.erroValidacao ? err.message : 'Não foi possível montar o arquivo. Tente de novo.' });
  }
});
salva.post('/nome', acaoPasta(async (req) => { await S.renomear(req.apres, req.body.nome); return { msg: 'Nome alterado.' }; }));
salva.post('/pasta', acaoPasta(async (req) => (await S.mover(req.apres, inteiro(req.body.pasta))) && { msg: inteiro(req.body.pasta) ? 'Apresentação movida.' : 'Apresentação tirada da pasta.' }));
salva.post('/excluir', async (req, res) => {
  await S.excluir(req.apres);
  req.session.flash = { tipo: 'ok', msg: `Apresentação "${req.apres.titulo}" excluída.` };
  res.redirect(voltarPara(req.apres.pasta_id));
});

router.get('/exemplo', (req, res) => baixar(res, 'Modelo com marcadores', A.modeloExemplo()));

// ---------- Modelos ----------

const receber = multer({ storage: multer.memoryStorage(), limits: { fileSize: A.MAX_MB * 1024 * 1024, files: 1, fields: 10 } }).single('arquivo');

// O arquivo chega por fetch (public/js/apresentacoes.js), com o CSRF no cabeçalho: não passa pelo leitor de imagens global
router.post('/modelos', (req, res, next) => {
  receber(req, res, async (erroUpload) => {
    const falhar = (erro) => res.status(422).json({ ok: false, erro });
    try {
      if (erroUpload) return falhar(erroUpload.code === 'LIMIT_FILE_SIZE' ? `O modelo pode ter no máximo ${A.MAX_MB} MB. No PowerPoint, use Arquivo > Compactar Mídia ou reduza as imagens.` : 'Não foi possível receber o arquivo.');
      if (!req.file) return falhar('Escolha o arquivo .pptx ou .potx.');
      const m = await A.importar(req.usuario, { buffer: req.file.buffer, nomeOriginal: Buffer.from(req.file.originalname, 'latin1').toString('utf8'), nome: texto(req.body.nome), paraTodos: req.body.para_todos === '1' });
      req.session.flash = { tipo: 'ok', msg: `Modelo "${m.nome}" importado.${m.analise.marcados ? ' Ele tem marcadores: os slides dele mandam na apresentação.' : ''}${m.analise.desconhecidas.length ? ` Atenção: marcador que não existe: ${m.analise.desconhecidas.map((x) => `{{${x}}}`).join(', ')}.` : ''}` };
      res.json({ ok: true, modelo: m.id });
    } catch (err) {
      if (err.erroValidacao) return falhar(err.message);
      next(err);
    }
  });
});

router.post('/modelos/:id', async (req, res) => {
  const r = await A.salvarModelo(req.usuario, inteiro(req.params.id), { nome: texto(req.body.nome), paraTodos: req.body.para_todos === '1', capa: texto(req.body.capa), conteudo: texto(req.body.conteudo), fim: texto(req.body.fim), fixos: [].concat(req.body.fixos || []), rodape: texto(req.body.rodape) });
  if (!r) return res.status(404).json({ ok: false, erro: 'Modelo não encontrado, ou só quem importou pode mudar.' });
  req.session.flash = { tipo: 'ok', msg: `Modelo "${r.nome}" salvo.` };
  res.json({ ok: true });
});

router.post('/modelos/:id/excluir', async (req, res) => {
  const m = await A.excluirModelo(req.usuario, inteiro(req.params.id));
  if (!m) return res.status(404).json({ ok: false, erro: 'Modelo não encontrado, ou só quem importou pode excluir.' });
  req.session.flash = { tipo: 'ok', msg: `Modelo "${m.nome}" excluído.` };
  res.json({ ok: true });
});

router.get('/modelos/:id/baixar', async (req, res) => {
  const m = await A.buscarModelo(req.usuario, inteiro(req.params.id));
  if (!m) return res.status(404).render('erro', { titulo: 'Modelo não encontrado', mensagem: 'Ele pode ter sido excluído ou deixou de ser compartilhado.' });
  baixar(res, m.nome, await A.arquivoDoModelo(m));
});

module.exports = router;
