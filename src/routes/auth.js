const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { exigirLogin } = require('../middleware/auth');
const { texto } = require('../helpers');
const cadastros = require('../services/cadastros');

const router = express.Router();

// Limite simples de tentativas de login por IP (10 a cada 15 minutos)
const tentativas = new Map();
function bloqueado(ip) {
  const t = tentativas.get(ip);
  if (!t || Date.now() > t.ate) return false;
  return t.qtd >= 10;
}
function registrarFalha(ip) {
  const t = tentativas.get(ip);
  if (!t || Date.now() > t.ate) tentativas.set(ip, { qtd: 1, ate: Date.now() + 15 * 60 * 1000 });
  else t.qtd += 1;
}

// Pedidos de cadastro por IP: no máximo 5 por hora
const pedidosCadastro = new Map();
function muitosPedidos(ip) {
  const t = pedidosCadastro.get(ip);
  if (!t || Date.now() > t.ate) { pedidosCadastro.set(ip, { qtd: 1, ate: Date.now() + 60 * 60 * 1000 }); return false; }
  t.qtd += 1;
  return t.qtd > 5;
}

function destinoSeguro(v) {
  return typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v : '/';
}

router.get('/login', (req, res) => {
  if (req.usuario) return res.redirect('/');
  res.render('login', {
    titulo: 'Entrar', mainClasse: 'acesso', erro: null, email: '', voltar: destinoSeguro(req.query.voltar), restaurado: req.query.restaurado === '1',
  });
});

router.post('/login', async (req, res) => {
  const email = texto(req.body.email).toLowerCase();
  const voltar = destinoSeguro(req.body.voltar);
  const falhar = (erro) => res.status(401).render('login', { titulo: 'Entrar', mainClasse: 'acesso', erro, email, voltar });

  if (bloqueado(req.ip)) return falhar('Muitas tentativas. Aguarde alguns minutos.');

  const { rows } = await db.query('SELECT id, senha_hash, ativo FROM usuarios WHERE email = $1', [email]);
  const u = rows[0];
  if (!u || !u.ativo || !(await bcrypt.compare(req.body.senha || '', u.senha_hash))) {
    // Pedido de cadastro ainda não analisado (e a senha é a do pedido): explica em vez de "senha inválida"
    if (!u && (await cadastros.pendenteComSenha(email, req.body.senha))) {
      return falhar('Seu cadastro ainda está aguardando a aprovação de um administrador. Você recebe um e-mail quando ele for liberado.');
    }
    registrarFalha(req.ip);
    return falhar('E-mail ou senha inválidos.');
  }
  tentativas.delete(req.ip);
  req.session.regenerate((err) => {
    if (err) return falhar('Erro ao iniciar a sessão.');
    req.session.usuarioId = u.id;
    // Quem tem a função Manutenção: a primeira tela depois de entrar abre o lembrete, se estiver pendente
    req.session.avisoManutencao = true;
    req.session.save(() => res.redirect(voltar));
  });
});

// ---------- Pedido de cadastro (público): vira usuário só quando um administrador aprova ----------
router.get('/cadastro', async (req, res) => {
  if (req.usuario) return res.redirect('/');
  res.render('cadastro', { titulo: 'Cadastrar', mainClasse: 'acesso', ...(await cadastros.opcoes()), valores: {}, erro: null, enviado: false });
});

router.post('/cadastro', async (req, res) => {
  if (req.usuario) return res.redirect('/');
  const op = await cadastros.opcoes();
  const { valores, senha, erro } = cadastros.lerPedido(req.body, op);
  const mostrar = (msg, status = 422) => res.status(status).render('cadastro', { titulo: 'Cadastrar', mainClasse: 'acesso', ...op, valores, erro: msg, enviado: false });
  if (erro) return mostrar(erro);
  if (muitosPedidos(req.ip)) return mostrar('Muitos pedidos de cadastro deste endereço. Aguarde uma hora e tente de novo.', 429);
  const conflito = await cadastros.solicitar(valores, senha);
  if (conflito) return mostrar(conflito, 409);
  res.render('cadastro', { titulo: 'Cadastro enviado', mainClasse: 'acesso', ...op, valores, erro: null, enviado: true });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
});

router.get('/conta', exigirLogin, (req, res) => {
  res.render('conta', { titulo: 'Minha conta' });
});

// Tema da interface (menu no topo). Pedido por fetch recebe JSON; sem JavaScript, volta para a página anterior.
router.post('/conta/tema', exigirLogin, async (req, res) => {
  const tema = ['auto', 'claro', 'escuro'].includes(req.body.tema) ? req.body.tema : null;
  if (tema) await db.query('UPDATE usuarios SET tema = $1 WHERE id = $2', [tema, req.usuario.id]);
  if (req.get('accept') && req.get('accept').includes('application/json')) {
    return res.status(tema ? 200 : 400).json({ ok: !!tema, tema });
  }
  const volta = req.get('referer');
  res.redirect(volta && volta.startsWith(`${req.protocol}://${req.get('host')}/`) ? volta : '/');
});

router.post('/conta/senha', exigirLogin, async (req, res) => {
  const { senha_atual: atual, nova_senha: nova, confirmar } = req.body;
  const { rows } = await db.query('SELECT senha_hash FROM usuarios WHERE id = $1', [req.usuario.id]);
  let erro = null;
  if (!(await bcrypt.compare(atual || '', rows[0].senha_hash))) erro = 'Senha atual incorreta.';
  else if (!nova || nova.length < 8) erro = 'A nova senha precisa ter pelo menos 8 caracteres.';
  else if (nova !== confirmar) erro = 'A confirmação não confere com a nova senha.';

  if (erro) {
    req.session.flash = { tipo: 'erro', msg: erro };
  } else {
    await db.query('UPDATE usuarios SET senha_hash = $1 WHERE id = $2', [await bcrypt.hash(nova, 10), req.usuario.id]);
    req.session.flash = { tipo: 'ok', msg: 'Senha alterada com sucesso.' };
  }
  res.redirect('/conta');
});

module.exports = router;
