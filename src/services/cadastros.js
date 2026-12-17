// Pedidos de cadastro (tela pública /cadastro, tabela solicitacoes_cadastro).
// Quem pede escolhe nome, e-mail, CPF, perfil de acesso e a equipe dele. Nada vira usuário aqui: o administrador
// (função Usuários) aprova em Administração > Usuários > Cadastros pendentes, podendo mudar tudo, ou recusa.
const bcrypt = require('bcryptjs');
const db = require('../db');
const email = require('./email');
const { texto, inteiro, cpfValido, sqlTemFuncao } = require('../helpers');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DUPLICADO_USUARIO = 'Já existe um cadastro com este e-mail ou CPF. Entre com a sua senha ou fale com o administrador.';
const DUPLICADO_PEDIDO = 'Já existe um pedido de cadastro com este e-mail ou CPF aguardando a aprovação de um administrador.';

// Opções da tela pública: só equipes ativas; todos os perfis de acesso
async function opcoes() {
  const [equipes, perfisAcesso] = await Promise.all([
    db.query('SELECT id, nome, recebe_chamados FROM equipes WHERE ativo ORDER BY nome'),
    db.query('SELECT id, nome, descricao, funcoes FROM perfis_acesso ORDER BY nome'),
  ]);
  return { equipes: equipes.rows, perfisAcesso: perfisAcesso.rows };
}

// Lê e valida o formulário público. Devolve { valores, erro } (erro = primeira mensagem, ou null)
function lerPedido(body, op) {
  const v = {
    nome: texto(body.nome).slice(0, 120),
    email: texto(body.email).toLowerCase().slice(0, 200),
    cpf: texto(body.cpf).replace(/\D/g, ''),
    perfilId: inteiro(body.perfil_id),
    equipeId: inteiro(body.equipe_id),
  };
  const senha = typeof body.senha === 'string' ? body.senha : '';
  const confirmar = typeof body.confirmar === 'string' ? body.confirmar : '';
  const perfil = op.perfisAcesso.find((p) => p.id === v.perfilId);
  const atende = !!(perfil && perfil.funcoes.includes('atendimento'));
  const equipe = op.equipes.find((e) => e.id === v.equipeId);

  let erro = null;
  if (!v.nome) erro = 'Informe o seu nome.';
  else if (!EMAIL_RE.test(v.email)) erro = 'Informe um e-mail válido.';
  else if (!cpfValido(v.cpf)) erro = 'CPF inválido. Ele identifica você na Voalle.';
  else if (!perfil) erro = 'Escolha o perfil de acesso.';
  else if (!equipe) erro = 'Escolha a sua equipe.';
  else if (atende && !equipe.recebe_chamados) erro = `O perfil ${perfil.nome} atende demandas: escolha uma equipe que recebe chamados (ex.: Sistemas (T.I) ou Suporte).`;
  else if (senha.length < 8) erro = 'A senha precisa ter pelo menos 8 caracteres.';
  else if (senha.length > 200) erro = 'A senha pode ter no máximo 200 caracteres.';
  else if (senha !== confirmar) erro = 'A confirmação não confere com a senha.';
  return { valores: v, senha, erro };
}

// Grava o pedido e avisa os administradores por e-mail. Devolve null ou a mensagem de erro (e-mail/CPF já usados).
async function solicitar(v, senha) {
  const { rows: usados } = await db.query(
    `SELECT 1 FROM usuarios WHERE email = $1 OR cpf = $2 OR email_original = $1 OR cpf_original = $2 LIMIT 1`,
    [v.email, v.cpf]
  );
  if (usados.length) return DUPLICADO_USUARIO;
  let pedido;
  try {
    ({ rows: [pedido] } = await db.query(
      `INSERT INTO solicitacoes_cadastro (nome, email, cpf, perfil_id, equipe_id, senha_hash)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [v.nome, v.email, v.cpf, v.perfilId, v.equipeId, await bcrypt.hash(senha, 10)]
    ));
  } catch (err) {
    if (err.code === '23505') return DUPLICADO_PEDIDO;
    throw err;
  }
  const [p, para] = await Promise.all([buscar(pedido.id), emailsAdministradores()]);
  await email.cadastroSolicitado(p, para);
  return null;
}

// Quem recebe o aviso de pedido novo: usuários ativos com a função Usuários
async function emailsAdministradores() {
  const { rows } = await db.query(
    `SELECT email FROM usuarios WHERE ativo AND excluido_em IS NULL AND email IS NOT NULL AND ${sqlTemFuncao('admin.usuarios')}`
  );
  return rows.map((r) => r.email);
}

const SELECT_PEDIDO = `
  SELECT c.id, c.nome, c.email, c.cpf, c.perfil_id, c.equipe_id, c.situacao, c.motivo, c.criado_em, c.decidido_em,
         p.nome AS perfil_nome, e.nome AS equipe_nome, d.nome AS decidido_por_nome, u.nome AS usuario_nome
    FROM solicitacoes_cadastro c
    LEFT JOIN perfis_acesso p ON p.id = c.perfil_id
    LEFT JOIN equipes e ON e.id = c.equipe_id
    LEFT JOIN usuarios d ON d.id = c.decidido_por
    LEFT JOIN usuarios u ON u.id = c.usuario_id`;

async function buscar(id) {
  const { rows: [p] } = await db.query(`${SELECT_PEDIDO} WHERE c.id = $1`, [id]);
  return p || null;
}

// Pendentes (mais antigos primeiro) e as últimas decisões
async function listar() {
  const [{ rows: pendentes }, { rows: decididos }] = await Promise.all([
    db.query(`${SELECT_PEDIDO} WHERE c.situacao = 'pendente' ORDER BY c.criado_em`),
    db.query(`${SELECT_PEDIDO} WHERE c.situacao <> 'pendente' ORDER BY c.decidido_em DESC NULLS LAST LIMIT 30`),
  ]);
  return { pendentes, decididos };
}

async function contarPendentes() {
  const { rows: [r] } = await db.query(`SELECT count(*)::int AS qtd FROM solicitacoes_cadastro WHERE situacao = 'pendente'`);
  return r.qtd;
}

// Login de quem ainda está com o pedido pendente: confere a senha do pedido para dar uma mensagem clara
async function pendenteComSenha(emailLogin, senha) {
  const { rows: [p] } = await db.query(
    `SELECT senha_hash FROM solicitacoes_cadastro WHERE email = $1 AND situacao = 'pendente'`, [emailLogin]
  );
  return !!(p && p.senha_hash && (await bcrypt.compare(senha || '', p.senha_hash)));
}

module.exports = { opcoes, lerPedido, solicitar, buscar, listar, contarPendentes, pendenteComSenha, EMAIL_RE };
