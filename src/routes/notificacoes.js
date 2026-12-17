// Central de notificações do usuário logado
const express = require('express');
const db = require('../db');
const { listar, contarNaoLidas } = require('../services/notificacoes');
const { inteiro, texto, temFuncao } = require('../helpers');

const router = express.Router();

function voltar(req, res, msg) {
  if (msg) req.session.flash = { tipo: 'ok', msg };
  const destino = texto(req.body && req.body.voltar);
  res.redirect(destino.startsWith('/') && !destino.startsWith('//') ? destino : '/notificacoes');
}

router.get('/', async (req, res) => {
  const filtro = req.query.filtro === 'nao-lidas' ? 'nao-lidas' : 'todas';
  const notificacoes = await listar(req.usuario.id, { somenteNaoLidas: filtro === 'nao-lidas' });
  res.render('notificacoes', { titulo: 'Notificações', notificacoes, filtro });
});

// Usado pelo navegador para atualizar o contador sem recarregar a página
router.get('/contagem', async (req, res) => {
  res.json({ naoLidas: await contarNaoLidas(req.usuario.id) });
});

// Botão "Ir para a demanda": marca como lida e abre a demanda
router.post('/:id/ir', async (req, res) => {
  const { rows } = await db.query(
    'UPDATE notificacoes SET lida = TRUE WHERE id = $1 AND usuario_id = $2 RETURNING demanda_id, tipo',
    [inteiro(req.params.id), req.usuario.id]
  );
  if (!rows[0]) return res.redirect('/notificacoes');
  // Alertas do servidor não são de uma demanda: abrem a tela Servidor (função Servidor)
  if (!rows[0].demanda_id) return res.redirect(String(rows[0].tipo).startsWith('servidor_') && temFuncao(req.usuario, 'admin.servidor') ? '/admin/servidor' : '/notificacoes');
  res.redirect(`/demandas/${rows[0].demanda_id}`);
});

router.post('/:id/lida', async (req, res) => {
  await db.query('UPDATE notificacoes SET lida = NOT lida WHERE id = $1 AND usuario_id = $2', [inteiro(req.params.id), req.usuario.id]);
  voltar(req, res);
});

router.post('/:id/excluir', async (req, res) => {
  await db.query('DELETE FROM notificacoes WHERE id = $1 AND usuario_id = $2', [inteiro(req.params.id), req.usuario.id]);
  voltar(req, res, 'Notificação excluída.');
});

router.post('/ler-todas', async (req, res) => {
  const r = await db.query('UPDATE notificacoes SET lida = TRUE WHERE usuario_id = $1 AND NOT lida', [req.usuario.id]);
  voltar(req, res, `${r.rowCount} notificação(ões) marcada(s) como lida(s).`);
});

router.post('/excluir-lidas', async (req, res) => {
  const r = await db.query('DELETE FROM notificacoes WHERE usuario_id = $1 AND lida', [req.usuario.id]);
  voltar(req, res, `${r.rowCount} notificação(ões) lida(s) excluída(s).`);
});

router.post('/excluir-todas', async (req, res) => {
  const r = await db.query('DELETE FROM notificacoes WHERE usuario_id = $1', [req.usuario.id]);
  voltar(req, res, `${r.rowCount} notificação(ões) excluída(s).`);
});

module.exports = router;
