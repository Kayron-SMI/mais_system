// Avisos de tela (modal no meio da tela): consultados pelo navegador em qualquer página (public/js/avisos.js)
const express = require('express');
const avisos = require('../services/avisos');

const router = express.Router();

router.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ avisos: await avisos.pendentes(req.usuario) });
});

// Entendi (visto) ou Desativar; devolve o que ainda falta ver
router.post('/:chave/:acao', async (req, res) => {
  const ok = await avisos.responder(req.usuario, req.params.chave, req.params.acao);
  if (!ok) return res.status(404).json({ ok: false });
  res.json({ ok: true, avisos: await avisos.pendentes(req.usuario) });
});

module.exports = router;
