// Apresentações (função Apresentações): escolhe o filtro e o modelo, vê os slides que vão sair e baixa o .pptx.
// As demandas são as mesmas que a pessoa vê em Demandas da equipe (mesmo recorte de equipes).
const express = require('express');
const multer = require('multer');
const A = require('../services/apresentacoes');
const { DIAS_A_VENCER, opcoesFiltrosLista, listarEquipe, listarTiposAndamento, lerPeriodo, equipesDaLista, equipeEscolhida } = require('../services/demandas');
const { inteiro, texto, vePainel, escopoPainel, fmtData, hoje } = require('../helpers');
const { negar } = require('../middleware/auth');

const router = express.Router();
router.use((req, res, next) => (vePainel(req.usuario) ? next() : negar(res)));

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
async function preparar(req) {
  const q = req.query;
  const dataHoje = hoje();
  const { equipes, todas } = await equipesDaLista(req.usuario);
  const equipeId = equipeEscolhida(equipes, q.equipe);
  const escopo = escopoPainel(equipes, equipeId);
  const recorte = todas && !equipeId ? { todas: true } : { escopo };
  const [opcoes, atendentes, tipos, modelos] = await Promise.all([
    opcoesFiltrosLista(recorte), listarEquipe([...escopo.atende, ...escopo.supervisiona]), listarTiposAndamento(), A.listarModelos(req.usuario),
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
    proximos: marcado('proximos', true), passos: typeof q.passos === 'string' ? q.passos.slice(0, 800) : '',
  };
  const contexto = {
    titulo: filtros.titulo || `${modelo.padrao && ['todas', 'encerradas', 'entregues_atraso'].includes(status) ? 'Entregas' : 'Demandas'} – ${resp ? resp.nome : equipe}`, periodo: periodo.nome, contagem: CONTAGEM[base], equipe, atendente: resp ? resp.nome : 'Todos', autor: req.usuario.nome,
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

router.get('/', async (req, res) => {
  const p = await preparar(req);
  res.render('apresentacoes', {
    titulo: 'Apresentações', ...p, d: undefined, resumo: p.d.resumo, periodos: periodos(p.dataHoje), statusLista: STATUS, basesPeriodo: BASES, agrupamentos: A.AGRUPAR, rodapes: A.RODAPES, maxMb: A.MAX_MB,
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
  const { d, plano, modelo } = await preparar(req);
  if (!plano.slides.length) return res.status(422).json({ ok: false, erro: 'Nenhuma demanda com esse filtro. Mude o período ou os filtros.' });
  try {
    await A.preencherAndamentos(d, plano);
    baixar(res, `${d.titulo} - ${d.periodo}`, A.gerar(await A.arquivoDoModelo(modelo), modelo.analise, d, plano));
  } catch (err) {
    console.error('Apresentação:', err);
    res.status(422).json({ ok: false, erro: err.erroValidacao ? err.message : 'Não foi possível montar a apresentação com esse modelo. Abra o modelo no PowerPoint, salve de novo e importe outra vez, ou use o modelo padrão.' });
  }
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
