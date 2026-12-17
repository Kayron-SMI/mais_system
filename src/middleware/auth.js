const db = require('../db');
const { ehEquipe, temFuncao } = require('../helpers');

// Recarrega o usuário logado a cada requisição (respeita desativação e troca de perfil)
async function carregarUsuario(req, res, next) {
  res.locals.usuario = null;
  if (!req.session.usuarioId) return next();
  const { rows } = await db.query(
    `SELECT u.id, u.nome, u.email, u.cpf, u.perfil, u.ativo,
            u.equipe_id AS equipe_principal_id, e.nome AS equipe_principal_nome, u.tema, u.manutencao_ignorada_em,
            u.perfil_id, p.nome AS perfil_nome, COALESCE(p.funcoes, '{}') AS funcoes,
            -- Equipes de que faz parte (só as ativas), em ordem alfabética; recebe = a equipe recebe chamados
            COALESCE((SELECT json_agg(json_build_object('id', e2.id, 'nome', e2.nome, 'recebe', e2.recebe_chamados) ORDER BY e2.nome)
                        FROM usuario_equipes ue JOIN equipes e2 ON e2.id = ue.equipe_id AND e2.ativo
                       WHERE ue.usuario_id = u.id), '[]') AS membro_equipes,
            -- Equipes que supervisiona (Administração > Equipes; helpers.supervisiona), em ordem alfabética
            COALESCE((SELECT json_agg(json_build_object('id', e3.id, 'nome', e3.nome) ORDER BY e3.nome) FROM equipe_supervisores es
                        JOIN equipes e3 ON e3.id = es.equipe_id AND e3.ativo WHERE es.usuario_id = u.id), '[]') AS supervisiona
       FROM usuarios u
       LEFT JOIN perfis_acesso p ON p.id = u.perfil_id
       LEFT JOIN equipes e ON e.id = u.equipe_id AND e.ativo
      WHERE u.id = $1`,
    [req.session.usuarioId]
  );
  const usuario = rows[0];
  if (!usuario || !usuario.ativo) {
    req.session.usuarioId = null;
    return next();
  }
  // Equipes em que atende: as dele que recebem chamados (equipe desativada = sem acesso a ela).
  // Sem a função Atender demandas, nenhuma (continua membro das equipes, para a Supervisão e os chamados).
  usuario.equipes = temFuncao(usuario, 'atendimento') ? usuario.membro_equipes.filter((e) => e.recebe) : [];
  usuario.equipes_ids = usuario.equipes.map((e) => e.id);
  usuario.supervisiona_ids = usuario.supervisiona.map((e) => e.id);
  usuario.supervisiona_nomes = usuario.supervisiona.map((e) => e.nome);
  // Equipe padrão do atendimento (sugerida ao registrar um atendimento): a principal, se atende nela, senão a primeira.
  // As telas de Demandas e Dashboards mostram TODAS as equipes da pessoa (filtro Equipe dentro da tela).
  const atual = usuario.equipes.find((e) => e.id === usuario.equipe_principal_id) || usuario.equipes[0] || null;
  usuario.equipe_id = atual ? atual.id : null;
  usuario.equipe_nome = atual ? atual.nome : null;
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
