const express = require('express');
const db = require('../db');
const email = require('../services/email');
const { exigirEquipe, exigirFuncao, negar } = require('../middleware/auth');
const { listarDemandas, contarDemandas, paginacao, opcoesFiltrosLista, ORDENS_LISTA, DIAS_A_VENCER, listarEquipe, listarEquipesAtivas, listarTiposAndamento, listarKanban, salvarOrdemKanban, DIAS_FINALIZADAS, lerPeriodo, ROTULOS_PERIODO } = require('../services/demandas');
const { metricas, graficosDashboard } = require('../services/dashboards');
const { listarLixeira, restaurar, apagarDefinitivamente } = require('../services/lixeira');
const { inteiro, texto, ehEquipe, vePainel, temFuncao, equipesDoPainel, escopoPainel, fmtData } = require('../helpers');
const preferencias = require('../services/preferencias');

const router = express.Router();

// Demandas da equipe: quem atende numa equipe, supervisiona alguma (Administração > Equipes) ou tem "Ver todas as
// demandas" (aí entram todas as equipes). Kanban e Excluídas: só quem atende.
function exigirPainel(req, res, next) {
  return vePainel(req.usuario) ? next() : negar(res);
}
// Equipes da tela Demandas da equipe (com "Ver todas as demandas", também as outras que recebem chamados)
async function equipesDaLista(usuario) {
  const todas = temFuncao(usuario, 'demandas.ver_todas') ? await listarEquipesAtivas({ recebem: true }) : null;
  return { equipes: equipesDoPainel(usuario, { todas }), todas: !!todas };
}
// Dashboards: com a função Dashboards, as equipes em que atende; supervisor, sempre as que supervisiona;
// com "Dashboards de todas as equipes", todas
function equipesDosDashboards(usuario) {
  return equipesDoPainel(usuario, { comAtendimento: ehEquipe(usuario) && temFuncao(usuario, 'dashboards') });
}
function exigirDashboards(req, res, next) {
  return temFuncao(req.usuario, 'dashboards.todas') || equipesDosDashboards(req.usuario).length ? next() : negar(res);
}
// Filtro Equipe da tela: uma das equipes da pessoa (ou null = todas)
function equipeEscolhida(equipes, valor) {
  const id = inteiro(valor);
  return equipes.some((e) => e.id === id) ? id : null;
}
// "Marketing", "Sistemas (T.I)", "suas equipes" ou "todas as equipes"
function nomeDoRecorte(equipes, equipeId, todas = false) {
  if (equipeId) return equipes.find((e) => e.id === equipeId).nome;
  if (todas) return 'todas as equipes';
  return equipes.length === 1 ? equipes[0].nome : 'suas equipes';
}

// Endereço da tela sem os campos do período (link "Limpar período")
function semPeriodo(req) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(req.query)) if (!/^(abertura|conclusao|prazo)_(de|ate)$/.test(k) && typeof v === 'string' && v) q.set(k, v);
  const s = q.toString();
  return req.baseUrl + req.path.replace(/\/$/, '') + (s ? '?' + s : '');
}

// Etiquetas dos filtros ativos da lista (com o X, que volta o campo ao padrão) e o "Limpar filtros"
const STATUS_LISTA = { abertas: 'Em aberto', vencidas: 'Prazo vencido', a_vencer: `A vencer (próximos ${DIAS_A_VENCER} dias)`, encerradas: 'Encerradas', entregues_atraso: 'Entregues em atraso', todas: 'Todas' };
function etiquetasDaLista({ filtros, equipes, equipe, tipos, periodo, statusForcado, opcoes }) {
  const lista = [];
  if (filtros.equipe) lista.push({ rotulo: `Equipe: ${equipes.find((e) => e.id === filtros.equipe).nome}`, tirar: { equipe: '' } });
  if (filtros.responsavel !== 'todos') {
    const p = filtros.responsavel === 'sem' ? { nome: 'Sem atendente' } : equipe.find((u) => String(u.id) === filtros.responsavel);
    if (p) lista.push({ rotulo: `Responsável: ${p.nome}`, tirar: { responsavel: 'todos' } });
  }
  if (filtros.status !== 'abertas' && !statusForcado) {
    const t = tipos.find((x) => String(x.id) === filtros.status);
    lista.push({ rotulo: `Status: ${STATUS_LISTA[filtros.status] || (t ? t.nome : filtros.status)}`, tirar: { status: 'abertas' } });
  }
  const nomeDe = (lista, id) => { const x = (lista || []).find((o) => String(o.id) === String(id)); return x ? x.nome : null; };
  if (filtros.tipo && nomeDe(opcoes.tipos, filtros.tipo)) lista.push({ rotulo: `Tipo: ${nomeDe(opcoes.tipos, filtros.tipo)}`, tirar: { tipo: '', categoria: '' } });
  if (filtros.categoria && nomeDe(opcoes.categorias, filtros.categoria)) lista.push({ rotulo: `Categoria: ${nomeDe(opcoes.categorias, filtros.categoria)}`, tirar: { categoria: '' } });
  if (filtros.solicitante && nomeDe(opcoes.solicitantes, filtros.solicitante)) lista.push({ rotulo: `Solicitante: ${nomeDe(opcoes.solicitantes, filtros.solicitante)}`, tirar: { solicitante: '' } });
  if (filtros.ordem !== 'prazo') lista.push({ rotulo: `Ordem: ${ORDENS_LISTA[filtros.ordem].nome}`, tirar: { ordem: 'prazo' } });
  for (const c of periodo.ativos) {
    if (periodo[`${c}_de`]) lista.push({ rotulo: `${ROTULOS_PERIODO[c]} – De: ${fmtData(periodo[`${c}_de`])}`, tirar: { [`${c}_de`]: '' } });
    if (periodo[`${c}_ate`]) lista.push({ rotulo: `${ROTULOS_PERIODO[c]} – Até: ${fmtData(periodo[`${c}_ate`])}`, tirar: { [`${c}_ate`]: '' } });
  }
  const qtd = lista.length; // os do modal Filtros (sem a pesquisa)
  if (filtros.q) lista.push({ rotulo: `Pesquisa: "${filtros.q}"`, tirar: { q: '' } });
  const limpar = { equipe: '', responsavel: 'todos', status: 'abertas', q: '', tipo: '', categoria: '', solicitante: '', ordem: 'prazo' };
  for (const c of Object.keys(ROTULOS_PERIODO)) { limpar[`${c}_de`] = ''; limpar[`${c}_ate`] = ''; }
  return { etiquetas: lista, qtdFiltros: qtd, limparFiltros: lista.length ? limpar : null };
}

function voltar(req, res, tipo, msg) {
  req.session.flash = { tipo, msg };
  res.redirect('/painel/excluidas');
}

// Demandas: SOMENTE as das equipes do usuário logado (as que as equipes em que atende recebem + as que as equipes
// que supervisiona recebem ou os membros delas abrem). O filtro Equipe escolhe uma delas.
router.get('/', exigirPainel, async (req, res) => {
  const { equipes, todas } = await equipesDaLista(req.usuario);
  const filtros = {
    equipe: equipeEscolhida(equipes, req.query.equipe),
    responsavel: texto(req.query.responsavel) || 'todos',
    status: texto(req.query.status) || 'abertas',
    q: texto(req.query.q),
    tipo: /^\d+$/.test(texto(req.query.tipo)) ? texto(req.query.tipo) : '',
    categoria: /^\d+$/.test(texto(req.query.categoria)) ? texto(req.query.categoria) : '',
    solicitante: /^\d+$/.test(texto(req.query.solicitante)) ? texto(req.query.solicitante) : '',
    ordem: ORDENS_LISTA[texto(req.query.ordem)] ? texto(req.query.ordem) : 'prazo',
  };
  const periodo = lerPeriodo(req.query);
  // Filtro por conclusão só encontra demandas concluídas: "Em aberto" (o padrão) vira "Todas"
  const statusForcado = periodo.ativos.includes('conclusao') && filtros.status === 'abertas';
  if (statusForcado) filtros.status = 'todas';
  const escopo = escopoPainel(equipes, filtros.equipe);
  // Vê todas sem equipe escolhida: todas as demandas (inclusive de equipes desativadas)
  const recorte = todas && !filtros.equipe ? { todas: true } : { escopo };
  // Opções de Tipo/Categoria/Solicitante: as que existem nas demandas do recorte. Categoria escolhida que não é do
  // tipo escolhido é ignorada (ex.: trocou o tipo e a categoria antiga ficou no endereço).
  const opcoes = await opcoesFiltrosLista(recorte);
  if (filtros.tipo && filtros.categoria && !opcoes.categorias.some((c) => String(c.id) === filtros.categoria && String(c.tipo_id) === filtros.tipo)) filtros.categoria = '';
  const opcoesLista = {
    responsavel: filtros.responsavel, status: filtros.status, q: filtros.q, periodo, ...recorte,
    tipo: filtros.tipo, categoria: filtros.categoria, solicitante: filtros.solicitante, ordem: filtros.ordem,
  };
  // Paginação: 5 por página (ou 10/20/25/50/100, escolha guardada por pessoa)
  const [porPagina, total] = await Promise.all([preferencias.porPagina(req.usuario.id, 'painel', req.query.por_pagina), contarDemandas(opcoesLista)]);
  const pag = paginacao(total, porPagina, req.query.pagina);
  const [demandas, equipe, tipos] = await Promise.all([
    listarDemandas({ ...opcoesLista, limite: porPagina, offset: pag.offset }),
    listarEquipe([...escopo.atende, ...escopo.supervisiona]), listarTiposAndamento(),
  ]);
  res.render('painel', {
    titulo: `Demandas da equipe – ${nomeDoRecorte(equipes, filtros.equipe, todas)}`, demandas, pag, opcoesPorPagina: preferencias.POR_PAGINA, opcoesFiltros: opcoes, ordensLista: ORDENS_LISTA, diasAVencer: DIAS_A_VENCER, equipe, equipes, todas, tipos, filtros, aba: 'demandas',
    periodo, rotulosPeriodo: ROTULOS_PERIODO, limparPeriodo: semPeriodo(req),
    ...etiquetasDaLista({ filtros, equipes, equipe, tipos, periodo, statusForcado, opcoes }),
  });
});

// Kanban INDIVIDUAL: só as demandas (das equipes em que atende) em que o usuário logado é o responsável.
// Não iniciadas | Em andamento | Finalizadas (a coluna depende do status; arrastar só reordena)
router.get('/kanban', exigirEquipe, async (req, res) => {
  // Período persistente: aplicado pelo modal (periodo_aplicado=1, mesmo vazio = limpar) ou vindo no endereço fica guardado;
  // sem nada no endereço, vale o último guardado.
  let pref = await preferencias.kanban(req.usuario.id);
  const veioNoEndereco = req.query.periodo_aplicado || Object.keys(req.query).some((k) => /^(abertura|conclusao|prazo)_(de|ate)$/.test(k));
  let periodo;
  if (veioNoEndereco) {
    periodo = lerPeriodo(req.query);
    const guardar = {};
    for (const [k, v] of Object.entries(periodo)) if (k !== 'ativos' && v) guardar[k] = v;
    pref = await preferencias.gravarKanban(req.usuario.id, { periodo: guardar });
  } else {
    periodo = lerPeriodo(pref.periodo);
  }
  const colunas = await listarKanban(req.usuario.equipes_ids, req.usuario.id, periodo);
  res.render('painel-kanban', {
    telaCheia: true,
    titulo: 'Meu Kanban', colunas, aba: 'kanban', diasFinalizadas: DIAS_FINALIZADAS, variasEquipes: req.usuario.equipes.length > 1,
    periodo, rotulosPeriodo: ROTULOS_PERIODO, limparPeriodo: '/painel/kanban?periodo_aplicado=1', prefKanban: pref,
  });
});

// Guarda a ordenação de uma coluna e/ou a busca rápida do Kanban (preferência do usuário, no servidor)
router.post('/kanban/preferencias', exigirEquipe, async (req, res) => {
  const parte = {};
  const coluna = texto(req.body.coluna);
  const ordem = texto(req.body.ordem);
  if (coluna || ordem) {
    if (!preferencias.COLUNAS.includes(coluna) || !preferencias.ORDENS.includes(ordem)) return res.status(400).json({ ok: false, erro: 'Ordenação inválida.' });
    parte.ordem = { [coluna]: ordem };
  }
  if (req.body.busca !== undefined) parte.busca = texto(req.body.busca).slice(0, 100);
  if (!Object.keys(parte).length) return res.status(400).json({ ok: false, erro: 'Nada para guardar.' });
  await preferencias.gravarKanban(req.usuario.id, parte);
  res.json({ ok: true });
});

// Nova ordem de uma coluna (arrastar e soltar). Só reordena as demandas do próprio usuário: não muda status, nem gera evento
router.post('/kanban/ordem', exigirEquipe, async (req, res) => {
  const ids = String(req.body.ids || '').split(',').map((v) => inteiro(v)).filter((v) => v && v > 0);
  if (!ids.length || ids.length > 1000 || new Set(ids).size !== ids.length) return res.status(400).json({ ok: false, erro: 'Lista inválida.' });
  const n = await salvarOrdemKanban(req.usuario.equipes_ids, req.usuario.id, ids);
  res.json({ ok: true, atualizadas: n });
});

// Dashboards: entregas, prazo e tendência (semanal, mensal ou anual) das equipes da pessoa (as em que atende, com a
// função Dashboards, e as que supervisiona). O filtro Equipe escolhe uma delas.
router.get('/dashboards', exigirDashboards, async (req, res) => {
  const equipes = equipesDosDashboards(req.usuario);
  const q = {};
  for (const c of ['agrupamento', 'periodo', 'de', 'ate', 'status', 'entrega', 'responsavel', 'equipe']) q[c] = texto(req.query[c]);
  const todas = temFuncao(req.usuario, 'dashboards.todas');
  const m = await metricas(q, { todas, escopo: escopoPainel(equipes) });
  res.render('painel-dashboards', {
    titulo: `Dashboards – ${nomeDoRecorte(m.equipes, m.filtros.equipe, todas)}`, ...m, ...graficosDashboard(m), equipesPainel: equipes, aba: 'dashboards', urlBase: '/painel/dashboards',
  });
});

// Excluídas das equipes em que atende: a equipe VÊ; só quem tem a função Excluir demandas restaura, apaga de vez ou
// remove registros. Com mais de uma equipe, o filtro Equipe escolhe uma delas.
router.get('/excluidas', exigirEquipe, async (req, res) => {
  const equipes = req.usuario.equipes;
  const equipeId = equipeEscolhida(equipes, req.query.equipe);
  const ids = equipeId ? [equipeId] : req.usuario.equipes_ids;
  const [lixeira, { rows: excluidas }] = await Promise.all([
    listarLixeira(ids),
    db.query(
      `SELECT x.*, u.nome AS excluida_por_nome FROM demandas_excluidas x
         LEFT JOIN usuarios u ON u.id = x.excluida_por
        WHERE x.equipe_id = ANY($1::int[]) ORDER BY x.excluida_em DESC LIMIT 500`,
      [ids]
    ),
  ]);
  res.render('painel-excluidas', {
    titulo: `Excluídas – ${nomeDoRecorte(equipes, equipeId)}`, lixeira, excluidas, equipes, equipeFiltro: equipeId, aba: 'excluidas',
  });
});

// Restaura uma demanda da lixeira (volta exatamente como estava)
router.post('/excluidas/:id/restaurar', exigirEquipe, exigirFuncao('demandas.excluir'), async (req, res) => {
  const d = await restaurar(inteiro(req.params.id), req.usuario);
  if (!d) return voltar(req, res, 'erro', 'Demanda não encontrada na lixeira das suas equipes.');
  email.demandaRestaurada(d, req.usuario).catch(console.error);
  req.session.flash = { tipo: 'ok', msg: `Demanda #${d.id} restaurada. O solicitante foi avisado por e-mail.` };
  res.redirect(`/demandas/${d.id}`);
});

// Apaga de vez uma demanda da lixeira (fica só o registro em "Excluídas definitivamente")
router.post('/excluidas/:id/apagar', exigirEquipe, exigirFuncao('demandas.excluir'), async (req, res) => {
  const d = await apagarDefinitivamente(inteiro(req.params.id), req.usuario);
  if (!d) return voltar(req, res, 'erro', 'Demanda não encontrada na lixeira das suas equipes.');
  let msg = `Demanda #${d.id} excluída definitivamente.`;
  if (d.voalle_protocolo) msg += ` A solicitação ${d.voalle_protocolo} continua na Voalle: cancele por lá, se for o caso.`;
  voltar(req, res, 'ok', msg);
});

// Remove um registro do histórico de exclusões definitivas (só das equipes em que atende)
router.post('/excluidas/registro/:id/remover', exigirEquipe, exigirFuncao('demandas.excluir'), async (req, res) => {
  const r = await db.query('DELETE FROM demandas_excluidas WHERE id = $1 AND equipe_id = ANY($2::int[])', [inteiro(req.params.id), req.usuario.equipes_ids]);
  voltar(req, res, r.rowCount ? 'ok' : 'erro', r.rowCount ? 'Registro removido do histórico.' : 'Registro não encontrado.');
});

module.exports = router;
