// E-mails automáticos. Sem SMTP_HOST configurado, os e-mails são apenas exibidos no console.
const nodemailer = require('nodemailer');
const db = require('../db');
const { fmtData, sqlTemFuncao, sqlMembroEquipe } = require('../helpers');

let transporte = null;
function obterTransporte() {
  if (!process.env.SMTP_HOST) return null;
  if (!transporte) {
    transporte = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return transporte;
}

function linkDemanda(id) {
  return `${(process.env.APP_URL || 'http://localhost:4000').replace(/\/$/, '')}/demandas/${id}`;
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function montarHtml(titulo, linhas, link, textoBotao = 'Abrir a demanda') {
  const itens = linhas
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#555"><b>${esc(k)}</b></td><td style="padding:4px 0">${esc(v).replace(/\n/g, '<br>')}</td></tr>`)
    .join('');
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222">
    <h2 style="font-size:18px">${esc(titulo)}</h2>
    <table>${itens}</table>
    <p><a href="${esc(link)}" style="display:inline-block;margin-top:12px;padding:8px 14px;background:#0b5cad;color:#fff;text-decoration:none;border-radius:4px">${esc(textoBotao)}</a></p>
    <p style="color:#888;font-size:12px">Mais System - Mais Internet</p>
  </div>`;
}

// Nunca deixa um erro de e-mail derrubar a ação do usuário
async function enviar({ para, assunto, html }) {
  const destinatarios = [].concat(para || []).filter(Boolean);
  if (!destinatarios.length) return;
  const t = obterTransporte();
  if (!t) {
    console.log(`[e-mail simulado] Para: ${destinatarios.join(', ')} | Assunto: ${assunto}`);
    return;
  }
  try {
    await t.sendMail({ from: process.env.SMTP_FROM, to: destinatarios.join(', '), subject: assunto, html });
  } catch (err) {
    console.error(`Falha ao enviar e-mail "${assunto}":`, err.message);
  }
}

// E-mails dos membros ativos da equipe que atende a demanda
async function emailsEquipe(equipeId) {
  const { rows } = await db.query(
    `SELECT email FROM usuarios WHERE ativo AND ${sqlTemFuncao('atendimento')} AND ${sqlMembroEquipe('$1')}`,
    [equipeId]
  );
  return rows.map((r) => r.email);
}

// d = demanda completa (consulta de services/demandas.buscarDemanda)

async function novaDemanda(d, qtdImagens = 0) {
  await enviar({
    para: await emailsEquipe(d.equipe_id),
    assunto: `[Demanda #${d.id}] Nova demanda (${d.equipe_nome}): ${d.titulo}`,
    html: montarHtml('Nova demanda aberta', [
      ['Solicitante', `${d.solicitante_nome}${d.solicitante_equipe ? ' – ' + d.solicitante_equipe : ''}`],
      ['Responsável', d.responsavel_nome],
      ['Título', d.titulo],
      ['Descrição', d.descricao],
      ['Imagens', qtdImagens ? qtdImagens + (qtdImagens > 1 ? ' imagens anexadas (veja no sistema)' : ' imagem anexada (veja no sistema)') : ''],
    ], linkDemanda(d.id)),
  });
}

async function triagem(d) {
  await enviar({
    para: d.solicitante_email,
    assunto: `[Chamado #${d.id}] Seu chamado foi triado`,
    html: montarHtml('Seu chamado foi triado', [
      ['Demanda', d.titulo],
      ['Responsável', d.responsavel_nome || 'Sem atendente'],
      ['Prazo', fmtData(d.prazo)],
      ['Status', d.status_nome],
    ], linkDemanda(d.id)),
  });
}

async function andamento(d, textoAndamento) {
  await enviar({
    para: d.solicitante_email,
    assunto: `[Chamado #${d.id}] ${d.status_nome}`,
    html: montarHtml('Seu chamado teve um novo andamento', [
      ['Demanda', d.titulo],
      ['Status', d.status_nome],
      ['Prazo', fmtData(d.prazo)],
      ['Responsável', d.responsavel_nome || 'Sem atendente'],
      ['Mensagem', textoAndamento],
    ], linkDemanda(d.id)),
  });
}

// Comentário avisa "a outra parte". papel do autor: 'equipe' | 'solicitante' | 'acompanhamento'
// (quem acompanha com "Ver todas as demandas" avisa os dois lados: solicitante e equipe)
async function comentario(d, autor, textoComentario, papel) {
  const ladoEquipe = async () => (d.responsavel_email ? [d.responsavel_email] : emailsEquipe(d.equipe_id));
  let para;
  if (papel === 'equipe') para = [d.solicitante_email];
  else if (papel === 'solicitante') para = await ladoEquipe();
  else para = [d.solicitante_email, ...(await ladoEquipe())];
  para = [...new Set(para.filter((e) => e && e !== autor.email))];
  await enviar({
    para,
    assunto: `[Demanda #${d.id}] Novo comentário de ${autor.nome}`,
    html: montarHtml('Novo comentário na demanda', [
      ['Demanda', d.titulo],
      ['Autor', autor.nome],
      ['Comentário', textoComentario],
    ], linkDemanda(d.id)),
  });
}

async function voalleCriada(d) {
  await enviar({
    para: d.solicitante_email,
    assunto: `[Chamado #${d.id}] Solicitação criada na Voalle – protocolo ${d.voalle_protocolo}`,
    html: montarHtml('Seu chamado foi registrado na Voalle', [
      ['Demanda', d.titulo],
      ['Protocolo Voalle', d.voalle_protocolo],
      ['Status', d.status_nome],
      ['Prazo', fmtData(d.prazo)],
    ], linkDemanda(d.id)),
  });
}

// O chamado já não existe: o botão leva para "Meus chamados"
async function demandaExcluida(d, autor, motivo) {
  const base = (process.env.APP_URL || 'http://localhost:4000').replace(/\/$/, '');
  await enviar({
    para: d.solicitante_email,
    assunto: `[Chamado #${d.id}] Chamado excluído`,
    html: montarHtml('Seu chamado foi excluído', [
      ['Demanda', `#${d.id} – ${d.titulo}`],
      ['Equipe', d.equipe_nome],
      ['Excluída por', autor.nome],
      ['Motivo', motivo],
      ['Protocolo Voalle', d.voalle_protocolo],
    ], `${base}/demandas/minhas`, 'Ver meus chamados'),
  });
}

async function demandaRestaurada(d, autor) {
  await enviar({
    para: d.solicitante_email,
    assunto: `[Chamado #${d.id}] Chamado restaurado`,
    html: montarHtml('Seu chamado foi restaurado', [
      ['Demanda', `#${d.id} – ${d.titulo}`],
      ['Equipe', d.equipe_nome],
      ['Restaurada por', autor.nome],
      ['Status', d.status_nome],
    ], linkDemanda(d.id)),
  });
}

// Aviso de prazo próximo, vencendo hoje ou vencido (para o responsável ou, sem responsável, a equipe)
async function avisoPrazo(d, titulo, para) {
  await enviar({
    para,
    assunto: `[Demanda #${d.id}] ${titulo}`,
    html: montarHtml(titulo, [
      ['Demanda', d.titulo],
      ['Prazo', fmtData(d.prazo)],
      ['Responsável', d.responsavel_nome || 'Sem atendente'],
      ['Status', d.status_nome],
    ], linkDemanda(d.id)),
  });
}

// Alerta de saúde do servidor (disco, memória, previsão) para os administradores
async function alertaServidor(a, para) {
  const base = (process.env.APP_URL || 'http://localhost:4000').replace(/\/$/, '');
  await enviar({
    para,
    assunto: `[Mais System] ${a.nivel === 'critico' ? 'CRÍTICO: ' : 'Atenção: '}${a.titulo}`,
    html: montarHtml(a.titulo, [['Situação', a.nivel === 'critico' ? 'Crítica' : 'Atenção'], ['Detalhe', a.texto]], base + '/admin/servidor', 'Ver a saúde do servidor'),
  });
}

// ---------- Pedidos de cadastro (tela pública /cadastro) ----------
function linkSistema(caminho) {
  return (process.env.APP_URL || 'http://localhost:4000').replace(/\/$/, '') + caminho;
}

// Para os administradores (função Usuários). Sem CPF no e-mail: ele aparece só na tela de análise.
async function cadastroSolicitado(p, para) {
  await enviar({
    para,
    assunto: `[Mais System] Pedido de cadastro: ${p.nome}`,
    html: montarHtml('Novo pedido de cadastro', [
      ['Nome', p.nome], ['E-mail', p.email], ['Perfil pedido', p.perfil_nome], ['Equipe', p.equipe_nome],
    ], linkSistema('/admin/usuarios/cadastros'), 'Analisar o pedido'),
  });
}

// Para quem pediu: acesso liberado, com o perfil e a equipe definidos pelo administrador
async function cadastroAprovado(u) {
  await enviar({
    para: u.email,
    assunto: '[Mais System] Seu cadastro foi aprovado',
    html: montarHtml('Seu acesso ao Mais System foi liberado', [
      ['Nome', u.nome], ['Perfil de acesso', u.perfil_nome], ['Equipe', u.equipe_nome],
      ['Como entrar', 'Use o seu e-mail e a senha que você escolheu no pedido.'],
    ], linkSistema('/login'), 'Entrar no Mais System'),
  });
}

async function cadastroRecusado(p, motivo) {
  await enviar({
    para: p.email,
    assunto: '[Mais System] Seu pedido de cadastro não foi aprovado',
    html: montarHtml('Seu pedido de cadastro não foi aprovado', [
      ['Nome', p.nome], ['Motivo', motivo || 'Não informado.'],
      ['Dúvidas', 'Fale com o administrador do sistema.'],
    ], linkSistema('/login'), 'Abrir o Mais System'),
  });
}

module.exports = { cadastroSolicitado, cadastroAprovado, cadastroRecusado, alertaServidor, avisoPrazo, novaDemanda, triagem, andamento, comentario, voalleCriada, demandaExcluida, demandaRestaurada, linkDemanda };
