// Perfis de acesso (Administração > Perfis de acesso): cada perfil tem uma lista de funções do catálogo
// (helpers.GRUPOS_FUNCOES) e cada usuário recebe um perfil. As permissões vêm só daqui.
const db = require('../db');
const { FUNCOES, normalizarFuncoes, perfilLegado } = require('../helpers');

// Funções que mantêm alguém capaz de administrar usuários e perfis (sem elas ninguém conserta os acessos)
const ESSENCIAIS = ['admin.usuarios', 'admin.perfis'];

async function listar(ex = db) {
  const { rows } = await ex.query(
    `SELECT p.*,
            (SELECT count(*) FROM usuarios u WHERE u.perfil_id = p.id AND u.excluido_em IS NULL)::int AS qtd_usuarios,
            (SELECT count(*) FROM usuarios u WHERE u.perfil_id = p.id AND u.excluido_em IS NOT NULL AND u.apagado_em IS NULL)::int AS qtd_lixeira,
            (SELECT array_agg(u.nome ORDER BY u.nome) FROM usuarios u
              WHERE u.perfil_id = p.id AND u.excluido_em IS NULL AND u.ativo) AS nomes_usuarios
       FROM perfis_acesso p ORDER BY p.nome`
  );
  return rows.map((p) => ({ ...p, funcoes: normalizarFuncoes(p.funcoes), nomes_usuarios: p.nomes_usuarios || [] }));
}

async function buscar(ex, id) {
  const { rows: [p] } = await ex.query('SELECT * FROM perfis_acesso WHERE id = $1', [id]);
  return p || null;
}

// Depois de qualquer mudança: precisa sobrar pelo menos um usuário ativo que administra usuários e perfis
async function garantirAdministrador(client) {
  const { rows: [r] } = await client.query(
    `SELECT count(*)::int AS n FROM usuarios u JOIN perfis_acesso p ON p.id = u.perfil_id
      WHERE u.ativo AND u.excluido_em IS NULL AND p.funcoes @> $1::TEXT[]`,
    [ESSENCIAIS]
  );
  if (!r.n) {
    const e = new Error('Precisa sobrar pelo menos um usuário ativo com as funções Usuários e Perfis de acesso; senão ninguém consegue mais liberar acessos.');
    e.erroValidacao = true;
    throw e;
  }
}

function ler(body) {
  const nome = typeof body.nome === 'string' ? body.nome.trim().slice(0, 80) : '';
  const descricao = typeof body.descricao === 'string' ? body.descricao.trim().slice(0, 300) : '';
  const funcoes = normalizarFuncoes(body.funcoes);
  return { nome, descricao: descricao || null, funcoes };
}

// Mantém a coluna antiga usuarios.perfil em dia (só compatibilidade; nenhuma permissão usa)
async function atualizarLegado(client, perfilId, funcoes) {
  await client.query('UPDATE usuarios SET perfil = $1 WHERE perfil_id = $2', [perfilLegado(funcoes), perfilId]);
}

module.exports = { ESSENCIAIS, FUNCOES, listar, buscar, garantirAdministrador, ler, atualizarLegado };
