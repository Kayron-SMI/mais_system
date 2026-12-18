// Formulário público: /f/<token>. Não exige login, a menos que o formulário peça (exige_login).
// Sem login, a resposta é anônima: não guarda usuário nem IP. Com login, guarda quem respondeu.
const express = require('express');
const fs = require('fs');
const db = require('../db');
const F = require('../services/formularios');
const { caminhoArquivo } = require('../services/anexos');
const { inteiro } = require('../helpers');

const router = express.Router();

// Limite simples contra envio em massa: 30 respostas por IP e formulário a cada 10 minutos
const JANELA_MS = 10 * 60 * 1000;
const MAX_ENVIOS = 30;
const envios = new Map();
function excedeuLimite(chave) {
  const agora = Date.now();
  const lista = (envios.get(chave) || []).filter((t) => agora - t < JANELA_MS);
  if (lista.length >= MAX_ENVIOS) { envios.set(chave, lista); return true; }
  lista.push(agora);
  envios.set(chave, lista);
  if (envios.size > 5000) envios.clear();
  return false;
}

async function porToken(token) {
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(token || '')) return null;
  const { rows: [f] } = await db.query('SELECT * FROM formularios WHERE token = $1', [token]);
  return f || null;
}

// Página pública: sem o menu do sistema (mesmo para quem está logado)
function mostrar(res, f, extra) {
  res.render('formulario-publico', { titulo: f ? f.titulo : 'Formulário', usuario: null, respondente: res.locals.usuario, mainClasse: 'pagina-formulario', f, valores: {}, erros: {}, situacao: 'aberto', tipos: F.TIPOS, ...extra });
}

async function jaRespondeu(f, usuario) {
  if (!f.uma_resposta || !usuario) return false;
  // Vale para a pesquisa atual: numa pesquisa nova (Reabrir para nova pesquisa) a pessoa responde de novo
  const { rowCount } = await db.query('SELECT 1 FROM formulario_respostas WHERE formulario_id = $1 AND usuario_id = $2 AND pesquisa = $3 LIMIT 1', [f.id, usuario.id, f.pesquisa_atual]);
  return rowCount > 0;
}

// Situação antes de mostrar/receber: null = pode responder
async function bloqueio(req, f) {
  if (!f) return 'inexistente';
  if (!f.aceitando) return 'encerrado';
  if (f.exige_login && !req.usuario) return 'login';
  if (await jaRespondeu(f, req.usuario)) return 'respondido';
  return null;
}

router.get('/:token', async (req, res) => {
  const f = await porToken(req.params.token);
  const b = await bloqueio(req, f);
  if (b === 'login') return res.redirect('/login?voltar=' + encodeURIComponent(req.originalUrl));
  if (b === 'inexistente') res.status(404);
  mostrar(res, f, { situacao: b || 'aberto' });
});

router.post('/:token', async (req, res) => {
  const f = await porToken(req.params.token);
  const b = await bloqueio(req, f);
  if (b === 'login') return res.redirect('/login?voltar=' + encodeURIComponent(req.originalUrl));
  if (b) return mostrar(res.status(b === 'inexistente' ? 404 : 409), f, { situacao: b });
  // Campo escondido que pessoas não preenchem (robôs sim): finge que deu certo
  if (req.body.site) return res.redirect(`/f/${f.token}/enviado`);
  if (excedeuLimite(`${req.ip}|${f.id}`)) {
    return mostrar(res.status(429), f, { valores: req.body, erroGeral: 'Muitos envios seguidos deste computador. Aguarde alguns minutos e tente de novo.' });
  }
  const { respostas, erros } = F.lerRespostas(f.campos, req.body);
  if (Object.keys(erros).length) {
    return mostrar(res.status(422), f, { valores: req.body, erros, erroGeral: 'Confira as perguntas marcadas abaixo.' });
  }
  // Grava na pesquisa atual, conferindo de novo que o formulário aceita respostas. FOR SHARE espera uma conclusão em
  // andamento (que trava o formulário): a resposta entra antes da fotografia do resultado ou é recusada.
  const { rowCount } = await db.query(
    `INSERT INTO formulario_respostas (formulario_id, usuario_id, respostas, pesquisa)
     SELECT id, $2, $3, pesquisa_atual FROM formularios WHERE id = $1 AND aceitando AND concluido_em IS NULL FOR SHARE`,
    [f.id, f.exige_login && req.usuario ? req.usuario.id : null, JSON.stringify(respostas)]
  );
  if (!rowCount) return mostrar(res.status(409), f, { situacao: 'encerrado' });
  res.redirect(`/f/${f.token}/enviado`);
});

router.get('/:token/enviado', async (req, res) => {
  const f = await porToken(req.params.token);
  if (!f) return mostrar(res.status(404), null, { situacao: 'inexistente' });
  mostrar(res, f, { situacao: 'enviado', podeOutra: f.aceitando && !f.uma_resposta });
});

// Imagens do formulário (banner e blocos): públicas para quem tem o link
router.get('/:token/img/:id', async (req, res) => {
  const f = await porToken(req.params.token);
  if (!f) return res.sendStatus(404);
  const { rows: [img] } = await db.query('SELECT arquivo, mime FROM formulario_imagens WHERE id = $1 AND formulario_id = $2', [inteiro(req.params.id), f.id]);
  const arquivo = img && caminhoArquivo(img.arquivo);
  if (!arquivo || !fs.existsSync(arquivo)) return res.sendStatus(404);
  res.set({ 'Content-Type': img.mime, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
  res.sendFile(arquivo);
});

module.exports = router;
