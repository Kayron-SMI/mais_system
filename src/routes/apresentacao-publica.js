// Link público de uma apresentação: /apresentacao/<token>. Sem login; só abre com o link ligado por quem criou.
// Entrega os slides já desenhados: os dados guardados, os slides ocultos e as fotos fora dos slides nunca saem daqui.
const express = require('express');
const S = require('../services/apresentacoes-salvas');
const { caminhoArquivo } = require('../services/anexos');
const { inteiro } = require('../helpers');

const router = express.Router();
router.use((req, res, next) => {
  res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  next();
});

router.get('/:token', async (req, res) => {
  const a = await S.porToken(req.params.token);
  if (!a) return res.status(404).render('apresentacao-ver', { titulo: 'Apresentação', slides: [], voltar: null, indisponivel: true });
  res.render('apresentacao-ver', { titulo: a.titulo, slides: S.paraApresentar(a), voltar: null });
});

router.get('/:token/foto/:id', async (req, res) => {
  const a = await S.porToken(req.params.token);
  const f = a && S.fotoPublica(a, inteiro(req.params.id));
  if (!f) return res.status(404).end();
  res.set({ 'Cache-Control': 'private, max-age=600', 'X-Content-Type-Options': 'nosniff' });
  res.type(f.mime).sendFile(caminhoArquivo(f.arquivo), (err) => { if (err && !res.headersSent) res.status(404).end(); });
});

module.exports = router;
