const express = require('express');
const db = require('../db');
const email = require('../services/email');
const { exigirEquipe, exigirFuncao } = require('../middleware/auth');
const { listarDemandas, listarEquipe, listarTiposAndamento, listarKanban, salvarOrdemKanban, DIAS_FINALIZADAS, lerPeriodo, ROTULOS_PERIODO } = require('../services/demandas');
const { metricas } = require('../services/dashboards');
const graficos = require('../services/graficos');
const { listarLixeira, contarLixeira, restaurar, apagarDefinitivamente } = require('../services/lixeira');
const { inteiro, texto } = require('../helpers');
const preferencias = require('../services/preferencias');

const router = express.Router();
router.use(exigirEquipe);

// Endereço da tela sem os campos do período (link "Limpar período")
function semPeriodo(req) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(req.query)) if (!/^(abertura|conclusao|prazo)_(de|ate)$/.test(k) && typeof v === 'string' && v) q.set(k, v);
  const s = q.toString();
  return req.baseUrl + req.path.replace(/\/$/, '') + (s ? '?' + s : '');
}

function voltar(req, res, tipo, msg) {
  req.session.flash = { tipo, msg };
  res.redirect('/painel/excluidas');
}

// Painel da equipe: SOMENTE as demandas da equipe do usuário logado
router.get('/', async (req, res) => {
  const equipeId = req.usuario.equipe_id;
  const filtros = {
    responsavel: texto(req.query.responsavel) || 'todos',
    status: texto(req.query.status) || 'abertas',
    q: texto(req.query.q),
  };
  const periodo = lerPeriodo(req.query);
  // Filtro por conclusão só encontra demandas concluídas: "Em aberto" (o padrão) vira "Todas"
  if (periodo.ativos.includes('conclusao') && filtros.status === 'abertas') filtros.status = 'todas';
  const [demandas, equipe, tipos, qtdLixeira] = await Promise.all([
    listarDemandas({ ...filtros, periodo, equipeId }), listarEquipe(equipeId), listarTiposAndamento(), contarLixeira(equipeId),
  ]);
  res.render('painel', {
    titulo: `Demandas – ${req.usuario.equipe_nome}`, demandas, equipe, tipos, filtros, qtdLixeira, aba: 'demandas',
    periodo, rotulosPeriodo: ROTULOS_PERIODO, limparPeriodo: semPeriodo(req),
  });
});

// Kanban INDIVIDUAL: só as demandas da equipe em que o usuário logado é o responsável.
// Não iniciadas | Em andamento | Finalizadas (a coluna depende do status; arrastar só reordena)
router.get('/kanban', async (req, res) => {
  const equipeId = req.usuario.equipe_id;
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
  const [colunas, qtdLixeira] = await Promise.all([listarKanban(equipeId, req.usuario.id, periodo), contarLixeira(equipeId)]);
  res.render('painel-kanban', {
    telaCheia: true,
    titulo: `Meu Kanban – ${req.usuario.equipe_nome}`, colunas, qtdLixeira, aba: 'kanban', diasFinalizadas: DIAS_FINALIZADAS,
    periodo, rotulosPeriodo: ROTULOS_PERIODO, limparPeriodo: '/painel/kanban?periodo_aplicado=1', prefKanban: pref,
  });
});

// Guarda a ordenação de uma coluna e/ou a busca rápida do Kanban (preferência do usuário, no servidor)
router.post('/kanban/preferencias', async (req, res) => {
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
router.post('/kanban/ordem', async (req, res) => {
  const ids = String(req.body.ids || '').split(',').map((v) => inteiro(v)).filter((v) => v && v > 0);
  if (!ids.length || ids.length > 1000 || new Set(ids).size !== ids.length) return res.status(400).json({ ok: false, erro: 'Lista inválida.' });
  const n = await salvarOrdemKanban(req.usuario.equipe_id, req.usuario.id, ids);
  res.json({ ok: true, atualizadas: n });
});

// Dashboards da equipe: entregas, prazo e tendência (semanal, mensal ou anual)
router.get('/dashboards', exigirFuncao('dashboards'), async (req, res) => {
  const equipeId = req.usuario.equipe_id;
  const q = {};
  for (const c of ['agrupamento', 'periodo', 'de', 'ate', 'status', 'entrega', 'responsavel']) q[c] = texto(req.query[c]);
  const [m, qtdLixeira] = await Promise.all([metricas(equipeId, q), contarLixeira(equipeId)]);
  const svgTendencia = graficos.linhas(m.serie, [
    { chave: 'abertas', nome: 'Abertas', classe: 's1' }, { chave: 'entregues', nome: 'Entregues', classe: 's2' },
  ], 'Demandas abertas e entregues por período');
  const svgPrazo = graficos.colunas(m.serie, [
    { chave: 'no_prazo', nome: 'No prazo', classe: 'ok' }, { chave: 'atrasadas', nome: 'Atrasadas', classe: 'atraso' },
    { chave: 'sem_prazo', nome: 'Sem prazo', classe: 'neutro' },
  ], 'Entregues por período: no prazo, atrasadas e sem prazo');
  res.render('painel-dashboards', {
    titulo: `Dashboards – ${req.usuario.equipe_nome}`, ...m, svgTendencia, svgPrazo, qtdLixeira, aba: 'dashboards',
  });
});

// Excluídas da equipe: a equipe VÊ; só quem tem a função Excluir demandas restaura, apaga de vez ou remove registros
router.get('/excluidas', async (req, res) => {
  const equipeId = req.usuario.equipe_id;
  const [lixeira, { rows: excluidas }] = await Promise.all([
    listarLixeira(equipeId),
    db.query(
      `SELECT x.*, u.nome AS excluida_por_nome FROM demandas_excluidas x
         LEFT JOIN usuarios u ON u.id = x.excluida_por
        WHERE x.equipe_id = $1 ORDER BY x.excluida_em DESC LIMIT 500`,
      [equipeId]
    ),
  ]);
  res.render('painel-excluidas', {
    titulo: `Excluídas – ${req.usuario.equipe_nome}`, lixeira, excluidas, qtdLixeira: lixeira.length, aba: 'excluidas',
  });
});

// Restaura uma demanda da lixeira (volta exatamente como estava)
router.post('/excluidas/:id/restaurar', exigirFuncao('demandas.excluir'), async (req, res) => {
  const d = await restaurar(inteiro(req.params.id), req.usuario);
  if (!d) return voltar(req, res, 'erro', 'Demanda não encontrada na lixeira da sua equipe.');
  email.demandaRestaurada(d, req.usuario).catch(console.error);
  req.session.flash = { tipo: 'ok', msg: `Demanda #${d.id} restaurada. O solicitante foi avisado por e-mail.` };
  res.redirect(`/demandas/${d.id}`);
});

// Apaga de vez uma demanda da lixeira (fica só o registro em "Excluídas definitivamente")
router.post('/excluidas/:id/apagar', exigirFuncao('demandas.excluir'), async (req, res) => {
  const d = await apagarDefinitivamente(inteiro(req.params.id), req.usuario);
  if (!d) return voltar(req, res, 'erro', 'Demanda não encontrada na lixeira da sua equipe.');
  let msg = `Demanda #${d.id} excluída definitivamente.`;
  if (d.voalle_protocolo) msg += ` A solicitação ${d.voalle_protocolo} continua na Voalle: cancele por lá, se for o caso.`;
  voltar(req, res, 'ok', msg);
});

// Remove um registro do histórico de exclusões definitivas (só da equipe do admin)
router.post('/excluidas/registro/:id/remover', exigirFuncao('demandas.excluir'), async (req, res) => {
  const r = await db.query('DELETE FROM demandas_excluidas WHERE id = $1 AND equipe_id = $2', [inteiro(req.params.id), req.usuario.equipe_id]);
  voltar(req, res, r.rowCount ? 'ok' : 'erro', r.rowCount ? 'Registro removido do histórico.' : 'Registro não encontrado.');
});

module.exports = router;
