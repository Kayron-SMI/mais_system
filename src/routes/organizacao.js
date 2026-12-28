// Organização pessoal: quadro estilo Trello de cada usuário. Privado: só o dono vê e mexe, menos nos cartões em que
// marcou alguém (a pessoa marcada vê o cartão, comenta, marca a checklist e conclui).
const express = require('express');
const org = require('../services/organizacao');
const { inteiro } = require('../helpers');

const router = express.Router();

// Erros de validação/permissão viram JSON { ok: false, erro }
function tratar(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      if (!e.org) throw e;
      res.status(e.status || 400).json({ ok: false, erro: e.message });
    }
  };
}

router.get('/', async (req, res) => {
  await org.iniciar(req.usuario.id);
  const [estado, pessoas] = await Promise.all([org.estado(req.usuario.id), org.pessoas()]);
  res.render('organizacao', { titulo: 'Organização pessoal', estado, pessoas, limites: org.LIMITES, abrir: inteiro(req.query.cartao) }); // ?cartao=<id>: abre o cartão (link das notificações)
});

router.get('/estado', tratar(async (req, res) => res.json({ ok: true, estado: await org.estado(req.usuario.id) })));
router.get('/arquivados', tratar(async (req, res) => res.json({ ok: true, ...(await org.arquivados(req.usuario.id)) })));
router.get('/cartoes/:id', tratar(async (req, res) => res.json({ ok: true, ...(await org.detalhe(req.usuario.id, req.params.id)) })));

// Todas as alterações: POST /organizacao/<ação> (CSRF no cabeçalho x-csrf-token). Devolve o quadro atualizado.
router.post('/:acao', tratar(async (req, res) => {
  const r = await org.executar(req.usuario.id, req.params.acao, req.body || {});
  const resposta = { ok: true, estado: await org.estado(req.usuario.id) };
  if (r.cartao) resposta.cartao = r.cartao;
  res.json(resposta);
}));

module.exports = router;
