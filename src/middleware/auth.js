const db = require('../db');
const { ehEquipe, temFuncao } = require('../helpers');

// Recarrega o usuário logado a cada requisição (respeita desativação e troca de perfil)
async function carregarUsuario(req, res, next) {
  res.locals.usuario = null;
  if (!req.session.usuarioId) return next();
  const { rows } = await db.query(
    `SELECT u.id, u.nome, u.email, u.cpf, u.perfil, u.ativo, u.setor_id, s.nome AS setor_nome,
            u.equipe_id, e.nome AS equipe_nome, u.tema, u.manutencao_ignorada_em,
            u.perfil_id, p.nome AS perfil_nome, COALESCE(p.funcoes, '{}') AS funcoes
       FROM usuarios u
       LEFT JOIN perfis_acesso p ON p.id = u.perfil_id
       LEFT JOIN setores s ON s.id = u.setor_id
       LEFT JOIN equipes e ON e.id = u.equipe_id AND e.ativo
      WHERE u.id = $1`,
    [req.session.usuarioId]
  );
  const usuario = rows[0];
  if (!usuario || !usuario.ativo) {
    req.session.usuarioId = null;
    return next();
  }
  // Equipe desativada = sem acesso ao atendimento
  if (!usuario.equipe_nome) usuario.equipe_id = null;
  req.usuario = usuario;
  res.locals.usuario = usuario;
  next();
}

function exigirLogin(req, res, next) {
  if (!req.usuario) {
    return res.redirect('/login?voltar=' + encodeURIComponent(req.originalUrl));
  }
  next();
}

function exigirEquipe(req, res, next) {
  if (!ehEquipe(req.usuario)) return negar(res);
  next();
}

// Função liberada pelo perfil de acesso do usuário (ex.: exigirFuncao('formularios'))
function exigirFuncao(chave) {
  return (req, res, next) => (temFuncao(req.usuario, chave) ? next() : negar(res));
}

function negar(res) {
  res.status(403).render('erro', { titulo: 'Acesso negado', mensagem: 'Você não tem permissão para acessar esta página.' });
}

module.exports = { carregarUsuario, exigirLogin, exigirEquipe, exigirFuncao, negar };
