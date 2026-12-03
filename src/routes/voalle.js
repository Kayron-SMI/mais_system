// Ações da integração com a Voalle (somente a equipe destino da demanda)
const express = require('express');
const db = require('../db');
const voalle = require('../services/voalle');
const voalleFluxo = require('../services/voalle-fluxo');
const { registrarEvento } = require('../services/eventos');
const { buscarDemanda } = require('../services/demandas');
const { exigirEquipe, negar } = require('../middleware/auth');
const { podeAtender, inteiro } = require('../helpers');

const router = express.Router();
router.use(exigirEquipe);

function ctx(req, demandaId) {
  return { usuarioId: req.usuario.id, demandaId };
}

async function carregar(req, res) {
  const id = inteiro(req.params.id);
  const demanda = id ? await buscarDemanda(id) : null;
  if (!demanda) {
    res.status(404).render('erro', { titulo: 'Demanda não encontrada', mensagem: 'Esta demanda não existe.' });
    return null;
  }
  if (!podeAtender(req.usuario, demanda)) {
    negar(res);
    return null;
  }
  if (!voalle.estaConfigurada()) {
    req.session.flash = { tipo: 'erro', msg: 'A integração com a Voalle não está configurada no .env.' };
    res.redirect(`/demandas/${demanda.id}`);
    return null;
  }
  return demanda;
}

// O envio não tem mais formulário (tipo, prioridade e prazo vêm da triagem): links antigos voltam para a demanda
router.get('/demandas/:id/enviar', (req, res) => {
  const id = inteiro(req.params.id);
  res.redirect(id ? `/demandas/${id}` : '/painel');
});

// Envio manual à Voalle com os dados da triagem (services/voalle-fluxo.js > enviarPelaTriagem).
// Só depois da triagem. Reenvio (quem já tem protocolo) cria um protocolo novo e exige confirmação.
router.post('/demandas/:id/enviar', async (req, res) => {
  const demanda = await carregar(req, res);
  if (!demanda) return;
  const reenvio = !!demanda.voalle_protocolo;
  let r;
  if (reenvio && req.body.confirmar_reenvio !== 'on') {
    r = { ok: false, msg: `Esta demanda já tem o protocolo ${demanda.voalle_protocolo}. Confirme para reenviar.` };
  } else {
    r = await voalleFluxo.enviarPelaTriagem(demanda.id, req.usuario.id, { reenvio });
  }
  req.session.flash = { tipo: r.ok ? 'ok' : 'erro', msg: r.msg };
  res.redirect(`/demandas/${demanda.id}`);
});

// Consulta manual da situação na Voalle
router.post('/demandas/:id/status', async (req, res) => {
  const demanda = await carregar(req, res);
  if (!demanda) return;
  if (!demanda.voalle_protocolo) {
    req.session.flash = { tipo: 'erro', msg: 'A demanda ainda não tem protocolo na Voalle.' };
    return res.redirect(`/demandas/${demanda.id}`);
  }
  try {
    const s = await voalle.consultarSolicitacao(
      { protocolo: demanda.voalle_protocolo, assignmentId: demanda.voalle_assignment_id }, ctx(req, demanda.id)
    );
    const partes = [`Status: ${s.status || 'não informado'}`];
    if (s.progresso !== null) partes.push(`Progresso: ${s.progresso}%`);
    if (s.equipe) partes.push(`Equipe: ${s.equipe}`);
    if (s.responsavel) partes.push(`Responsável: ${s.responsavel}`);
    const resumo = partes.join(' · ');
    await registrarEvento(db, {
      demandaId: demanda.id, autorId: req.usuario.id, tipo: 'voalle_status', interno: true,
      texto: `Voalle – protocolo ${demanda.voalle_protocolo}\n${resumo}`, dados: s,
    });
    req.session.flash = { tipo: 'ok', msg: `Voalle: ${resumo}` };
  } catch (err) {
    req.session.flash = { tipo: 'erro', msg: err.message };
  }
  res.redirect(`/demandas/${demanda.id}`);
});

module.exports = router;
