// Agenda (função Agenda): calendário do mês com os compromissos da pessoa e os em que foi convidada
const express = require('express');
const agenda = require('../services/agenda');
const { inteiro, texto, hoje } = require('../helpers');

const router = express.Router();

function voltar(req, res, tipo, msg, dia) {
  req.session.flash = { tipo, msg };
  res.redirect(`/agenda${dia && agenda.dataValida(dia) ? `?dia=${dia}` : ''}`);
}

// ?dia=AAAA-MM-DD: mês e dia selecionado; ?evento=<id>: abre o compromisso (links dos avisos e das notificações)
router.get('/', async (req, res) => {
  const aberto = await agenda.buscar(req.usuario.id, inteiro(req.query.evento));
  const pedido = texto(req.query.dia);
  const dia = aberto ? aberto.inicio.slice(0, 10) : agenda.dataValida(pedido) && pedido > '1970-02-01' && pedido < '2999-12-01' ? pedido : hoje();
  const grade = agenda.grade(dia);
  const [eventos, proximos, pessoas] = await Promise.all([
    agenda.entre(req.usuario.id, grade.dias[0], grade.dias[grade.dias.length - 1]), agenda.proximos(req.usuario.id), agenda.convidaveis(req.usuario.id),
  ]);
  const comQuando = (e) => ({ ...e, quando: agenda.quando(e), meu: e.dono_id === req.usuario.id });
  res.render('agenda', {
    titulo: 'Agenda', dia, dataHoje: hoje(), grade, eventos: eventos.map(comQuando), proximos: proximos.map(comQuando), pessoas,
    aberto: aberto ? comQuando(aberto) : null, naoAchou: !!req.query.evento && !aberto, avisos: agenda.AVISOS, limites: agenda.LIMITES,
  });
});

router.post('/', async (req, res) => {
  const r = await agenda.criar(req.usuario, req.body);
  if (r.erro) return voltar(req, res, 'erro', r.erro, texto(req.body.data_inicio));
  voltar(req, res, 'ok', 'Compromisso criado.', r.dia);
});

router.post('/:id', async (req, res) => {
  const r = await agenda.editar(req.usuario, inteiro(req.params.id), req.body);
  if (r.naoEncontrado) return voltar(req, res, 'erro', 'Compromisso não encontrado, ou só quem criou pode alterar.');
  if (r.erro) return voltar(req, res, 'erro', r.erro, texto(req.body.data_inicio));
  voltar(req, res, 'ok', 'Compromisso salvo.', r.dia);
});

router.post('/:id/excluir', async (req, res) => {
  const e = await agenda.excluir(req.usuario, inteiro(req.params.id));
  voltar(req, res, e ? 'ok' : 'erro', e ? 'Compromisso excluído.' : 'Compromisso não encontrado, ou só quem criou pode excluir.', e && e.inicio.slice(0, 10));
});

router.post('/:id/sair', async (req, res) => {
  const e = await agenda.sair(req.usuario, inteiro(req.params.id));
  voltar(req, res, e ? 'ok' : 'erro', e ? 'Você saiu do compromisso.' : 'Compromisso não encontrado.', e && e.inicio.slice(0, 10));
});

module.exports = router;
