// Administração: cadastros (usuários, perfis de acesso, equipes, categorias, tipos de andamento), servidor,
// backup e manutenção. Cada área exige a sua função (helpers.AREAS_ADMIN), liberada pelo perfil de acesso.
// Quem administra usuários gerencia os de TODAS as equipes, mas só vê as demandas da própria equipe.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { negar } = require('../middleware/auth');
const { registrarEvento } = require('../services/eventos');
const voalle = require('../services/voalle');
const voalleFluxo = require('../services/voalle-fluxo');
const saude = require('../services/saude');
const backup = require('../services/backup');
const manutencao = require('../services/manutencao');
const perfis = require('../services/perfis');
const cadastros = require('../services/cadastros');
const email = require('../services/email');
const { PERFIS, GRUPOS_FUNCOES, AREAS_ADMIN, temFuncao, areaAdminInicial, perfilLegado, sqlTemFuncao, inteiro, texto, cpfValido } = require('../helpers');

const router = express.Router();
// Cada área (/admin/<area>) exige a sua função. /admin/excluidas e /admin/setores só redirecionam (o destino confere o acesso).
const FUNCAO_DA_AREA = Object.fromEntries(AREAS_ADMIN);
router.use((req, res, next) => {
  const area = req.path.split('/')[1] || '';
  if (area === '' || area === 'excluidas' || area === 'setores') return next();
  return temFuncao(req.usuario, FUNCAO_DA_AREA[area]) ? next() : negar(res);
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function voltar(req, res, destino, tipo, msg) {
  req.session.flash = { tipo, msg };
  res.redirect(destino);
}

// Executa a gravação e traduz erros comuns do banco
// Formulário enviado por fetch (data-envio-fetch, cabeçalho x-resposta: json): responde JSON, e em erro a tela
// mostra a mensagem sem recarregar, mantendo o que foi digitado.
async function salvar(req, res, destino, msgOk, fn) {
  const json = req.get('x-resposta') === 'json';
  const falhar = (msg) => (json ? res.status(422).json({ ok: false, erro: msg }) : voltar(req, res, destino, 'erro', msg));
  try {
    await fn();
    if (json) {
      req.session.flash = { tipo: 'ok', msg: msgOk };
      return res.json({ ok: true, destino });
    }
    voltar(req, res, destino, 'ok', msgOk);
  } catch (err) {
    if (err.code === '23505') {
      const campo = /cpf/.test(err.constraint || '') ? 'CPF' : /email/.test(err.constraint || '') ? 'e-mail' : 'nome';
      return falhar(`Já existe um cadastro com esse ${campo}.`);
    }
    if (err.erroValidacao) return falhar(err.message);
    throw err;
  }
}

function validacao(msg) {
  const e = new Error(msg);
  e.erroValidacao = true;
  return e;
}

// Nomes das equipes de que o usuário (alias u) faz parte, separados por vírgula
const EQUIPES_DO_USUARIO = "(SELECT string_agg(eq.nome, ', ' ORDER BY eq.nome) FROM usuario_equipes ue JOIN equipes eq ON eq.id = ue.equipe_id WHERE ue.usuario_id = u.id) AS equipe_nome";

// Grava as equipes de que o usuário faz parte (usuario_equipes). A principal (usuarios.equipe_id) é uma delas.
// As equipes que ele supervisiona continuam sempre (supervisor é integrante automaticamente).
async function salvarEquipesUsuario(client, usuarioId, equipeIds) {
  await client.query('DELETE FROM usuario_equipes WHERE usuario_id = $1', [usuarioId]);
  if (equipeIds.length) {
    await client.query(
      'INSERT INTO usuario_equipes (usuario_id, equipe_id) SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING', [usuarioId, equipeIds]
    );
  }
  await client.query(
    'INSERT INTO usuario_equipes (usuario_id, equipe_id) SELECT usuario_id, equipe_id FROM equipe_supervisores WHERE usuario_id = $1 ON CONFLICT DO NOTHING', [usuarioId]
  );
}

const listarEquipes = async () => (await db.query('SELECT * FROM equipes ORDER BY nome')).rows;

router.get('/', (req, res) => {
  const destino = areaAdminInicial(req.usuario);
  return destino ? res.redirect(destino) : negar(res);
});

// ---------- Usuários ----------

router.get('/usuarios', async (req, res) => {
  const [{ rows: usuarios }, equipes] = await Promise.all([
    db.query(`SELECT u.*, p.nome AS perfil_nome, ep.nome AS equipe_principal_nome,
                ${EQUIPES_DO_USUARIO},
                COALESCE((SELECT array_agg(ue.equipe_id) FROM usuario_equipes ue WHERE ue.usuario_id = u.id), '{}') AS equipe_ids,
                (SELECT string_agg(eq.nome, ', ' ORDER BY eq.nome) FROM equipe_supervisores es JOIN equipes eq ON eq.id = es.equipe_id
                  WHERE es.usuario_id = u.id) AS supervisiona_nomes,
                COALESCE((SELECT array_agg(es.equipe_id) FROM equipe_supervisores es WHERE es.usuario_id = u.id), '{}') AS supervisiona_ids
                FROM usuarios u
                LEFT JOIN equipes ep ON ep.id = u.equipe_id
                LEFT JOIN perfis_acesso p ON p.id = u.perfil_id
               WHERE u.excluido_em IS NULL
               ORDER BY u.ativo DESC, u.nome`),
    listarEquipes(),
  ]);
  const semCpf = usuarios.filter((u) => u.ativo && !u.cpf);
  res.render('admin/usuarios', { titulo: 'Cadastros – Usuários', usuarios, equipes, perfisAcesso: await perfis.listar(), grupos: GRUPOS_FUNCOES, semCpf });
});

// Lixeira de usuários (submenu próprio): quem pode voltar e o registro de quem foi excluído de vez
router.get('/usuarios/lixeira', async (req, res) => {
  const { rows: lixeiraUsuarios } = await db.query(
    `SELECT u.id, u.nome, u.email_original, COALESCE(p.nome, u.perfil) AS perfil, u.excluido_em, ${EQUIPES_DO_USUARIO}, x.nome AS excluido_por_nome
       FROM usuarios u LEFT JOIN usuarios x ON x.id = u.excluido_por
       LEFT JOIN perfis_acesso p ON p.id = u.perfil_id
      WHERE u.excluido_em IS NOT NULL AND u.apagado_em IS NULL ORDER BY u.excluido_em DESC`
  );
  const { rows: excluidos } = await db.query(
    `SELECT x.*, u.nome AS excluido_por_nome FROM usuarios_excluidos x LEFT JOIN usuarios u ON u.id = x.excluido_por
      ORDER BY x.excluido_em DESC LIMIT 50`
  );
  res.render('admin/usuarios-lixeira', { titulo: 'Cadastros – Lixeira de usuários', excluidos, lixeiraUsuarios });
});

async function lerUsuario(body) {
  const u = {
    nome: texto(body.nome),
    email: texto(body.email).toLowerCase(),
    cpf: texto(body.cpf).replace(/\D/g, ''),
    perfilId: inteiro(body.perfil_id),
    // Equipe principal (equipe_id) + as outras de que faz parte (caixas equipe_ids)
    equipeId: inteiro(body.equipe_id),
    senha: body.senha || '',
  };
  u.equipeIds = [...new Set([u.equipeId, ...[].concat(body.equipe_ids || []).map(inteiro)].filter(Boolean))];
  if (!u.nome) throw validacao('Informe o nome.');
  if (!EMAIL_RE.test(u.email)) throw validacao('E-mail inválido.');
  if (!cpfValido(u.cpf)) throw validacao(`CPF inválido para ${u.nome}. O CPF é obrigatório: identifica a pessoa na Voalle.`);
  const perfil = u.perfilId ? await perfis.buscar(db, u.perfilId) : null;
  if (!perfil) throw validacao('Escolha o perfil de acesso.');
  u.perfil = perfil;
  // Toda pessoa é de uma equipe (a principal) e pode estar em outras. O perfil diz o que ela faz em cada uma.
  if (!u.equipeId) throw validacao(`Escolha a equipe de ${u.nome}.`);
  const { rows: eqs } = await db.query('SELECT id, recebe_chamados FROM equipes WHERE id = ANY($1::int[])', [u.equipeIds]);
  if (eqs.length !== u.equipeIds.length) throw validacao('Equipe inválida.');
  if (perfil.funcoes.includes('atendimento') && !eqs.some((e) => e.recebe_chamados)) {
    throw validacao(`O perfil ${perfil.nome} atende demandas: ${u.nome} precisa estar em ao menos uma equipe que recebe chamados (ex.: Sistemas (T.I) ou Marketing).`);
  }
  if (u.senha && u.senha.length < 8) throw validacao('A senha precisa ter pelo menos 8 caracteres.');
  return u;
}

router.post('/usuarios', (req, res) => salvar(req, res, '/admin/usuarios', 'Usuário criado.', async () => {
  const u = await lerUsuario(req.body);
  if (!u.senha) throw validacao('Informe a senha inicial.');
  const senhaHash = await bcrypt.hash(u.senha, 10);
  await db.transacao(async (client) => {
    const { rows: [novo] } = await client.query(
      `INSERT INTO usuarios (nome, email, cpf, perfil, perfil_id, equipe_id, senha_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [u.nome, u.email, u.cpf, perfilLegado(u.perfil.funcoes), u.perfil.id, u.equipeId, senhaHash]
    );
    await salvarEquipesUsuario(client, novo.id, u.equipeIds);
  });
}));

router.post('/usuarios/:id', (req, res) => salvar(req, res, '/admin/usuarios', 'Usuário atualizado.', async () => {
  const id = inteiro(req.params.id);
  const u = await lerUsuario(req.body);
  const ativo = req.body.ativo === 'on';
  if (id === req.usuario.id) {
    if (!ativo) throw validacao('Você não pode desativar a sua própria conta.');
    if (!u.perfil.funcoes.includes('admin.usuarios')) {
      throw validacao(`O perfil ${u.perfil.nome} não tem a função Usuários: você perderia o acesso a esta tela. Peça a outro administrador para mudar o seu perfil.`);
    }
  }
  const senhaHash = u.senha ? await bcrypt.hash(u.senha, 10) : null;
  await db.transacao(async (client) => {
    // Mudou o CPF: o ID da pessoa na Voalle será buscado de novo no próximo envio
    await client.query(
      `UPDATE usuarios SET nome = $1, email = $2, perfil = $3, perfil_id = $4, equipe_id = $5, ativo = $6,
              voalle_pessoa_id = CASE WHEN cpf IS DISTINCT FROM $7 THEN NULL ELSE voalle_pessoa_id END,
              cpf = $7, senha_hash = COALESCE($9, senha_hash)
        WHERE id = $8 AND excluido_em IS NULL`,
      [u.nome, u.email, perfilLegado(u.perfil.funcoes), u.perfil.id, u.equipeId, ativo, u.cpf, id, senhaHash]
    );
    await salvarEquipesUsuario(client, id, u.equipeIds);
    await perfis.garantirAdministrador(client);
  });
}));

// ---------- Cadastros pendentes (pedidos feitos na tela pública /cadastro) ----------
// Aprovar cria o usuário com os dados do modal (o administrador pode mudar tudo o que a pessoa escolheu) e a senha
// que ela definiu no pedido. Recusar só registra a decisão (com motivo opcional). Os dois avisam a pessoa por e-mail.

router.get('/usuarios/cadastros', async (req, res) => {
  const [{ pendentes, decididos }, equipes, perfisAcesso] = await Promise.all([cadastros.listar(), listarEquipes(), perfis.listar()]);
  res.render('admin/usuarios-cadastros', { titulo: 'Cadastros – Cadastros pendentes', pendentes, decididos, equipes, perfisAcesso });
});

router.post('/usuarios/cadastros/:id/aprovar', (req, res) => salvar(req, res, '/admin/usuarios/cadastros', 'Cadastro aprovado: a pessoa já pode entrar e foi avisada por e-mail.', async () => {
  const id = inteiro(req.params.id);
  const u = await lerUsuario({ ...req.body, senha: '' });
  const novo = await db.transacao(async (client) => {
    const { rows: [p] } = await client.query(
      `SELECT id, senha_hash FROM solicitacoes_cadastro WHERE id = $1 AND situacao = 'pendente' FOR UPDATE`, [id]
    );
    if (!p || !p.senha_hash) throw validacao('Este pedido já foi analisado.');
    const { rows: [criado] } = await client.query(
      `INSERT INTO usuarios (nome, email, cpf, perfil, perfil_id, equipe_id, senha_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [u.nome, u.email, u.cpf, perfilLegado(u.perfil.funcoes), u.perfil.id, u.equipeId, p.senha_hash]
    );
    await salvarEquipesUsuario(client, criado.id, u.equipeIds);
    await client.query(
      `UPDATE solicitacoes_cadastro SET situacao = 'aprovado', usuario_id = $1, decidido_por = $2, decidido_em = now(), senha_hash = NULL
        WHERE id = $3`,
      [criado.id, req.usuario.id, id]
    );
    return criado;
  });
  const { rows: equipesNomes } = await db.query('SELECT nome FROM equipes WHERE id = ANY($1::int[]) ORDER BY nome', [u.equipeIds]);
  await email.cadastroAprovado({ id: novo.id, nome: u.nome, email: u.email, perfil_nome: u.perfil.nome, equipe_nome: equipesNomes.map((e) => e.nome).join(', ') });
}));

router.post('/usuarios/cadastros/:id/recusar', async (req, res) => {
  const id = inteiro(req.params.id);
  const motivo = texto(req.body.motivo).slice(0, 500) || null;
  const { rows: [p] } = await db.query(
    `UPDATE solicitacoes_cadastro SET situacao = 'recusado', motivo = $1, decidido_por = $2, decidido_em = now(), senha_hash = NULL
      WHERE id = $3 AND situacao = 'pendente' RETURNING nome, email`,
    [motivo, req.usuario.id, id]
  );
  if (!p) return voltar(req, res, '/admin/usuarios/cadastros', 'erro', 'Este pedido já foi analisado.');
  await email.cadastroRecusado(p, motivo);
  voltar(req, res, '/admin/usuarios/cadastros', 'ok', `Pedido de ${p.nome} recusado. A pessoa foi avisada por e-mail.`);
});

// ---------- Lixeira de usuários ----------
// Excluir: move para a lixeira. O usuário perde o acesso na hora e some das listas; e-mail e CPF ficam livres
//   (guardados em email_original/cpf_original) e as demandas em que era o responsável voltam para "Sem atendente".
// Restaurar: volta como estava (se o e-mail e o CPF ainda estiverem livres).
// Excluir do histórico: sem nenhum registro ligado, o cadastro é apagado; com histórico, fica só o nome.

async function usuarioNaLixeira(client, id) {
  const { rows: [u] } = await client.query(
    `SELECT u.*, ${EQUIPES_DO_USUARIO}, p.nome AS perfil_nome FROM usuarios u
       LEFT JOIN perfis_acesso p ON p.id = u.perfil_id
      WHERE u.id = $1 AND u.excluido_em IS NOT NULL AND u.apagado_em IS NULL FOR UPDATE OF u`,
    [id]
  );
  return u || null;
}

router.post('/usuarios/:id/excluir', async (req, res) => {
  const id = inteiro(req.params.id);
  if (id === req.usuario.id) return voltar(req, res, '/admin/usuarios', 'erro', 'Você não pode excluir a sua própria conta.');

  let resultado;
  try {
    resultado = await db.transacao(async (client) => {
      const { rows: [u] } = await client.query(
        'SELECT * FROM usuarios WHERE id = $1 AND excluido_em IS NULL FOR UPDATE', [id]
      );
      if (!u) return null;
      // Demandas em que era o responsável voltam para "Sem atendente", com registro no histórico
      const { rows: demandas } = await client.query(
        'SELECT id, encerrada FROM demandas WHERE responsavel_id = $1 AND excluida_em IS NULL', [id]
      );
      await client.query('UPDATE demandas SET responsavel_id = NULL WHERE responsavel_id = $1', [id]);
      for (const d of demandas) {
        await registrarEvento(client, {
          demandaId: d.id, autorId: null, tipo: 'apontamento', interno: true,
          texto: `Responsável removido: ${u.nome} foi excluído do sistema. A demanda voltou para "Sem atendente".`,
        });
      }
      await client.query('DELETE FROM notificacoes WHERE usuario_id = $1', [id]);
      await client.query(
        `UPDATE usuarios SET email_original = email, cpf_original = cpf, email = NULL, cpf = NULL,
                ativo = FALSE, excluido_em = now(), excluido_por = $1
          WHERE id = $2`,
        [req.usuario.id, id]
      );
      await perfis.garantirAdministrador(client);
      return { u, emAberto: demandas.filter((d) => !d.encerrada).length };
    });
  } catch (err) {
    if (err.erroValidacao) return voltar(req, res, '/admin/usuarios', 'erro', err.message);
    throw err;
  }

  if (!resultado) return voltar(req, res, '/admin/usuarios', 'erro', 'Usuário não encontrado.');
  let msg = `Usuário ${resultado.u.nome} movido para a lixeira: perdeu o acesso, e o e-mail e o CPF ficaram livres. Dá para restaurar em Administração › Usuários › Lixeira de usuários.`;
  if (resultado.emAberto) msg += ` ${resultado.emAberto} demanda(s) em aberto voltaram para "Sem atendente".`;
  voltar(req, res, '/admin/usuarios', 'ok', msg);
});

router.post('/usuarios/:id/restaurar', async (req, res) => {
  const id = inteiro(req.params.id);
  const resultado = await db.transacao(async (client) => {
    const u = await usuarioNaLixeira(client, id);
    if (!u) return { erro: 'Usuário não encontrado na lixeira.' };
    // O e-mail e o CPF ficaram livres enquanto ele estava na lixeira: confere se ninguém os pegou
    const { rows: conflitos } = await client.query(
      `SELECT nome, CASE WHEN email = $1 THEN 'e-mail' ELSE 'CPF' END AS campo FROM usuarios
        WHERE id <> $3 AND ((email IS NOT NULL AND email = $1) OR (cpf IS NOT NULL AND cpf = $2))`,
      [u.email_original, u.cpf_original, id]
    );
    if (conflitos.length) {
      return { erro: `Não dá para restaurar ${u.nome}: o ${conflitos[0].campo} dele agora é de ${conflitos[0].nome}. Altere o cadastro de ${conflitos[0].nome} ou exclua ${u.nome} do histórico.` };
    }
    if (u.equipe_id) {
      const { rows: [eq] } = await client.query('SELECT ativo FROM equipes WHERE id = $1', [u.equipe_id]);
      if (!eq || !eq.ativo) await client.query('UPDATE usuarios SET equipe_id = NULL WHERE id = $1', [id]);
    }
    await client.query(
      `UPDATE usuarios SET email = email_original, cpf = cpf_original, email_original = NULL, cpf_original = NULL,
              ativo = TRUE, excluido_em = NULL, excluido_por = NULL
        WHERE id = $1`,
      [id]
    );
    return { u };
  });
  if (resultado.erro) return voltar(req, res, '/admin/usuarios/lixeira', 'erro', resultado.erro);
  voltar(req, res, '/admin/usuarios/lixeira', 'ok', `Usuário ${resultado.u.nome} restaurado, com o mesmo e-mail, CPF, senha, perfil e equipe. As demandas que voltaram para "Sem atendente" não voltam para ele automaticamente.`);
});

router.post('/usuarios/:id/apagar', async (req, res) => {
  const id = inteiro(req.params.id);
  const resultado = await db.transacao(async (client) => {
    const u = await usuarioNaLixeira(client, id);
    if (!u) return null;
    const { rows: [c] } = await client.query(
      `SELECT (SELECT count(*) FROM demandas WHERE solicitante_id = $1)::int AS demandas_abertas_por_ele,
              (SELECT count(*) FROM demandas WHERE responsavel_id = $1 OR excluida_por = $1)::int AS outras_demandas,
              (SELECT count(*) FROM eventos WHERE autor_id = $1)::int AS registros_no_historico,
              (SELECT count(*) FROM voalle_logs WHERE usuario_id = $1)::int AS chamadas_voalle`,
      [id]
    );
    const temHistorico = c.demandas_abertas_por_ele + c.outras_demandas + c.registros_no_historico + c.chamadas_voalle > 0;
    // Quadro pessoal (Organização pessoal) é só dele: sai junto
    await client.query('DELETE FROM org_listas WHERE usuario_id = $1', [id]);
    await client.query('DELETE FROM org_etiquetas WHERE usuario_id = $1', [id]);
    if (temHistorico) {
      // Fica só o nome, para o histórico das demandas continuar legível
      await client.query(
        `UPDATE usuarios SET nome = $1, email_original = NULL, cpf_original = NULL, senha_hash = '!',
                voalle_pessoa_id = NULL, equipe_id = NULL, setor_id = NULL, apagado_em = now()
          WHERE id = $2`,
        [`${u.nome} (excluído)`, id]
      );
      await client.query('DELETE FROM usuario_equipes WHERE usuario_id = $1', [id]);
      await client.query('DELETE FROM equipe_supervisores WHERE usuario_id = $1', [id]);
    } else {
      await client.query('DELETE FROM usuarios WHERE id = $1', [id]);
    }
    await client.query(
      `INSERT INTO usuarios_excluidos (usuario_id, nome, perfil, equipe_nome, modo, detalhes, excluido_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [temHistorico ? id : null, u.nome, u.perfil_nome || u.perfil, u.equipe_nome, temHistorico ? 'historico_preservado' : 'apagado', JSON.stringify(c), req.usuario.id]
    );
    return { u, temHistorico };
  });
  if (!resultado) return voltar(req, res, '/admin/usuarios/lixeira', 'erro', 'Usuário não encontrado na lixeira.');
  voltar(req, res, '/admin/usuarios/lixeira', 'ok', resultado.temHistorico
    ? `${resultado.u.nome} excluído do histórico. Como tinha registros, só o nome ficou nas demandas.`
    : `${resultado.u.nome} excluído do histórico: o cadastro foi apagado por completo.`);
});

// ---------- Perfis de acesso ----------
// Cada perfil é uma lista de funções (helpers.GRUPOS_FUNCOES). Mudar o perfil vale na hora para todos os usuários dele.

router.get('/perfis', async (req, res) => {
  res.render('admin/perfis', { titulo: 'Cadastros – Perfis de acesso', perfisAcesso: await perfis.listar(), grupos: GRUPOS_FUNCOES });
});

router.post('/perfis', (req, res) => salvar(req, res, '/admin/perfis', 'Perfil de acesso criado.', async () => {
  const p = perfis.ler(req.body);
  if (!p.nome) throw validacao('Informe o nome do perfil.');
  await db.query('INSERT INTO perfis_acesso (nome, descricao, funcoes) VALUES ($1, $2, $3)', [p.nome, p.descricao, p.funcoes]);
}));

router.post('/perfis/:id', (req, res) => salvar(req, res, '/admin/perfis', 'Perfil de acesso atualizado. Vale na hora para todos os usuários dele.', async () => {
  const id = inteiro(req.params.id);
  const p = perfis.ler(req.body);
  if (!p.nome) throw validacao('Informe o nome do perfil.');
  if (id === req.usuario.perfil_id && !p.funcoes.includes('admin.perfis')) {
    throw validacao('Este é o seu perfil: sem a função Perfis de acesso, você perderia o acesso a esta tela.');
  }
  await db.transacao(async (client) => {
    const atual = await perfis.buscar(client, id);
    if (!atual) throw validacao('Perfil não encontrado.');
    // Os usuários continuam nas equipes deles: sem a função Atender demandas, só deixam de atender
    await client.query('UPDATE perfis_acesso SET nome = $1, descricao = $2, funcoes = $3 WHERE id = $4', [p.nome, p.descricao, p.funcoes, id]);
    await perfis.atualizarLegado(client, id, p.funcoes);
    await perfis.garantirAdministrador(client);
  });
}));

router.post('/perfis/:id/excluir', (req, res) => salvar(req, res, '/admin/perfis', 'Perfil de acesso excluído.', async () => {
  const id = inteiro(req.params.id);
  const { rows: [r] } = await db.query('SELECT count(*)::int AS n FROM usuarios WHERE perfil_id = $1 AND apagado_em IS NULL', [id]);
  if (r.n) throw validacao(`Este perfil ainda tem ${r.n} usuário(s), contando os da lixeira de usuários. Mude o perfil deles antes de excluir.`);
  await db.transacao(async (client) => {
    // Excluídos do histórico (só o nome ficou) não precisam de perfil
    await client.query('UPDATE usuarios SET perfil_id = NULL WHERE perfil_id = $1 AND apagado_em IS NOT NULL', [id]);
    await client.query('DELETE FROM perfis_acesso WHERE id = $1', [id]);
  });
}));

// ---------- Equipes ----------

router.get('/equipes', async (req, res) => {
  const { rows: equipes } = await db.query(
    `SELECT e.*,
            (SELECT count(*) FROM usuarios u JOIN usuario_equipes ue ON ue.usuario_id = u.id
              WHERE ue.equipe_id = e.id AND u.ativo AND u.excluido_em IS NULL)::int AS qtd_membros,
            (SELECT count(*) FROM usuarios u JOIN usuario_equipes ue ON ue.usuario_id = u.id
              WHERE ue.equipe_id = e.id AND u.ativo AND u.excluido_em IS NULL AND ${sqlTemFuncao('atendimento', 'u')})::int AS qtd_atendentes,
            (SELECT count(*) FROM demandas d WHERE d.equipe_id = e.id AND NOT d.encerrada AND d.excluida_em IS NULL)::int AS qtd_abertas,
            COALESCE((SELECT array_agg(es.usuario_id) FROM equipe_supervisores es JOIN usuarios u ON u.id = es.usuario_id
                       WHERE es.equipe_id = e.id AND u.excluido_em IS NULL), '{}') AS supervisores_ids,
            COALESCE((SELECT json_agg(json_build_object('id', u.id, 'nome', u.nome || CASE WHEN u.ativo THEN '' ELSE ' (inativo)' END) ORDER BY u.nome)
                        FROM equipe_supervisores es JOIN usuarios u ON u.id = es.usuario_id
                       WHERE es.equipe_id = e.id AND u.excluido_em IS NULL), '[]') AS supervisores_lista,
            (SELECT string_agg(u.nome, ', ' ORDER BY u.nome) FROM equipe_supervisores es JOIN usuarios u ON u.id = es.usuario_id
              WHERE es.equipe_id = e.id AND u.excluido_em IS NULL) AS supervisores_nomes
       FROM equipes e ORDER BY e.ativo DESC, e.recebe_chamados DESC, e.nome`
  );
  // Quem pode ser supervisor ou integrante: qualquer usuário ativo (o perfil não importa). Vai para o seletor.
  const { rows: pessoas } = await db.query(
    `SELECT u.id, u.nome, u.email, p.nome AS perfil_nome, ep.nome AS equipe_nome
       FROM usuarios u LEFT JOIN perfis_acesso p ON p.id = u.perfil_id LEFT JOIN equipes ep ON ep.id = u.equipe_id
      WHERE u.ativo AND u.excluido_em IS NULL ORDER BY u.nome`
  );
  // Integrantes de cada equipe (fora da lixeira; inativos aparecem marcados). principal = a equipe principal da pessoa
  const { rows: linhasMembros } = await db.query(
    `SELECT ue.equipe_id, u.id, u.nome, u.email, u.ativo, u.equipe_id = ue.equipe_id AS principal, p.nome AS perfil_nome
       FROM usuario_equipes ue JOIN usuarios u ON u.id = ue.usuario_id LEFT JOIN perfis_acesso p ON p.id = u.perfil_id
      WHERE u.excluido_em IS NULL ORDER BY u.nome`
  );
  const membros = {};
  for (const m of linhasMembros) (membros[m.equipe_id] = membros[m.equipe_id] || []).push(m);
  // Listas da Voalle para a configuração da abertura automática (cache de 10 min)
  let voalleListas = null;
  let voalleErro = null;
  if (voalle.estaConfigurada()) {
    try {
      const ctx = { usuarioId: req.usuario.id };
      const [tipos, slas, locais] = await Promise.all([voalle.listarTiposSolicitacao(ctx), voalle.listarSlas(ctx), voalle.listarLocais(ctx)]);
      const tiposPorEquipe = {};
      for (const tp of tipos) (tiposPorEquipe[tp.equipe] = tiposPorEquipe[tp.equipe] || []).push(tp);
      voalleListas = { tiposPorEquipe, slas: slas.filter((s) => !s.manual), locais };
    } catch (err) {
      voalleErro = err.message;
    }
  }
  res.render('admin/equipes', { titulo: 'Cadastros – Equipes', equipes, pessoas, membros, voalleListas, voalleErro });
});

// Endereço antigo da configuração da Voalle (agora é a etapa Voalle do modal da equipe)
router.post('/equipes/:id/voalle', (req, res) => res.redirect('/admin/equipes'));

const lista = (v) => [...new Set([].concat(v || []).map(inteiro).filter(Boolean))];

// Dados da equipe no formulário (modal em etapas):
// - Detalhes: nome, recebe chamados, abertura automática na Voalle (dos chamados que os integrantes abrem) e
//   supervisores (vários; os já escolhidos que ficaram inativos continuam valendo);
// - Integrantes (só com integrantes_campo): a lista completa de quem fica na equipe;
// - Voalle (só com voalle_campo): tipo/SLA/local da abertura (usados se a abertura simplificada não estiver parametrizada no ERP).
async function lerEquipe(body, atual = null) {
  const e = {
    nome: texto(body.nome),
    recebe: body.recebe_chamados === 'on',
    voalleAuto: body.voalle_abertura_automatica === 'on',
    supervisores: lista(body.supervisores),
    integrantes: body.integrantes_campo === '1' ? lista(body.integrantes) : null,
    voalle: null,
  };
  if (!e.nome) throw validacao('Informe o nome da equipe.');
  if (e.supervisores.length) {
    const jaEram = atual ? atual.supervisores : [];
    const { rows } = await db.query('SELECT id FROM usuarios WHERE id = ANY($1::int[]) AND excluido_em IS NULL AND (ativo OR id = ANY($2::int[]))', [e.supervisores, jaEram]);
    if (rows.length !== e.supervisores.length) throw validacao('Supervisor inválido: escolha usuários ativos.');
  }
  if (body.voalle_campo === '1') {
    e.voalle = { tipoId: inteiro(body.voalle_tipo_id), slaId: inteiro(body.voalle_sla_id), localId: inteiro(body.voalle_local_id) };
  }
  return e;
}

// Tipo e SLA da Voalle: os dois juntos (ou nenhum), existentes e sem SLA Manual. Só consulta a Voalle se mudaram.
async function validarVoalle(req, v, atual = null) {
  if (!v || (!v.tipoId && !v.slaId)) return;
  if (atual && atual.voalle_tipo_id === v.tipoId && atual.voalle_sla_id === v.slaId) return;
  if (!voalle.estaConfigurada()) throw validacao('A integração com a Voalle não está configurada no .env.');
  if (!v.tipoId || !v.slaId) throw validacao('Voalle: informe o tipo de solicitação e o SLA juntos (ou deixe os dois vazios).');
  const ctx = { usuarioId: req.usuario.id };
  const [tipos, slas] = await Promise.all([voalle.listarTiposSolicitacao(ctx), voalle.listarSlas(ctx)]);
  if (!tipos.some((tp) => tp.id === v.tipoId)) throw validacao('Voalle: tipo de solicitação não encontrado.');
  const sla = slas.find((s) => s.id === v.slaId);
  if (!sla) throw validacao('Voalle: SLA não encontrado.');
  if (sla.manual) throw validacao('Voalle: o SLA Manual exige prazo, que só existe depois da triagem. Escolha outro SLA.');
}

// Integrantes: grava a lista nova da equipe (só usuários fora da lixeira). Quem entra e não tinha equipe principal ganha
// esta. Quem sai e tinha esta como principal passa para outra equipe dele (preferindo uma que recebe chamados); quem ficaria
// sem equipe, ou atende e ficaria sem equipe que recebe chamados, não sai. Você não se tira de uma equipe que atende.
async function salvarIntegrantes(client, req, equipeId, ids, recebe) {
  const { rows: atuais } = await client.query(
    `SELECT u.id, u.nome, u.equipe_id, ${sqlTemFuncao('atendimento', 'u')} AS atende
       FROM usuario_equipes ue JOIN usuarios u ON u.id = ue.usuario_id
      WHERE ue.equipe_id = $1 AND u.excluido_em IS NULL`,
    [equipeId]
  );
  const atuaisIds = atuais.map((u) => u.id);
  const entram = ids.filter((id) => !atuaisIds.includes(id));
  const saem = atuais.filter((u) => !ids.includes(u.id));
  if (entram.length) {
    const { rows } = await client.query('SELECT id FROM usuarios WHERE id = ANY($1::int[]) AND excluido_em IS NULL', [entram]);
    if (rows.length !== entram.length) throw validacao('Integrante inválido: escolha usuários cadastrados.');
    await client.query('INSERT INTO usuario_equipes (usuario_id, equipe_id) SELECT unnest($1::int[]), $2 ON CONFLICT DO NOTHING', [entram, equipeId]);
    await client.query('UPDATE usuarios SET equipe_id = $2 WHERE id = ANY($1::int[]) AND equipe_id IS NULL', [entram, equipeId]);
  }
  for (const u of saem) {
    if (u.id === req.usuario.id && (req.usuario.equipes_ids || []).includes(equipeId)) {
      throw validacao('Você não pode se tirar de uma equipe em que atende. Peça a outro administrador.');
    }
    const { rows: outras } = await client.query(
      `SELECT e.id, e.recebe_chamados FROM usuario_equipes ue JOIN equipes e ON e.id = ue.equipe_id
        WHERE ue.usuario_id = $1 AND ue.equipe_id <> $2 ORDER BY e.ativo DESC, e.recebe_chamados DESC, e.nome`,
      [u.id, equipeId]
    );
    if (!outras.length) throw validacao(`${u.nome} só faz parte desta equipe: toda pessoa precisa de uma equipe. Inclua outra em Usuários antes de tirar.`);
    if (u.atende && recebe && !outras.some((o) => o.recebe_chamados)) {
      throw validacao(`${u.nome} atende demandas e ficaria sem equipe que recebe chamados. Troque o perfil ou inclua outra equipe antes.`);
    }
    await client.query('DELETE FROM usuario_equipes WHERE usuario_id = $1 AND equipe_id = $2', [u.id, equipeId]);
    if (u.equipe_id === equipeId) await client.query('UPDATE usuarios SET equipe_id = $1 WHERE id = $2', [outras[0].id, u.id]);
  }
}
// Supervisores da equipe. Supervisor é integrante automaticamente: entra em usuario_equipes (e, sem equipe principal,
// fica com esta). Deixar de supervisionar não tira da equipe (tira-se em Integrantes).
async function salvarSupervisores(client, equipeId, ids) {
  await client.query('DELETE FROM equipe_supervisores WHERE equipe_id = $1', [equipeId]);
  if (ids.length) {
    await client.query('INSERT INTO equipe_supervisores (equipe_id, usuario_id) SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING', [equipeId, ids]);
    await client.query('INSERT INTO usuario_equipes (usuario_id, equipe_id) SELECT unnest($2::int[]), $1 ON CONFLICT DO NOTHING', [equipeId, ids]);
    await client.query('UPDATE usuarios SET equipe_id = $1 WHERE id = ANY($2::int[]) AND equipe_id IS NULL', [equipeId, ids]);
  }
}
async function nomeLivre(nome, id = null) {
  const { rows } = await db.query('SELECT 1 FROM equipes WHERE lower(nome) = lower($1) AND id IS DISTINCT FROM $2', [nome, id]);
  if (rows.length) throw validacao(`Já existe uma equipe chamada ${nome}.`);
}

router.post('/equipes', (req, res) => salvar(req, res, '/admin/equipes', 'Equipe criada.', async () => {
  const e = await lerEquipe(req.body);
  await nomeLivre(e.nome);
  await validarVoalle(req, e.voalle);
  await db.transacao(async (client) => {
    const { rows: [nova] } = await client.query(
      'INSERT INTO equipes (nome, recebe_chamados, voalle_abertura_automatica) VALUES ($1, $2, $3) RETURNING id', [e.nome, e.recebe, e.voalleAuto]
    );
    await salvarSupervisores(client, nova.id, e.supervisores);
    if (e.integrantes) await salvarIntegrantes(client, req, nova.id, [...e.integrantes, ...e.supervisores], e.recebe);
    if (e.voalle) {
      await client.query('UPDATE equipes SET voalle_tipo_id = $1, voalle_sla_id = $2, voalle_local_id = $3 WHERE id = $4',
        [e.voalle.tipoId, e.voalle.slaId, e.voalle.localId, nova.id]);
    }
  });
}));

router.post('/equipes/:id', (req, res) => salvar(req, res, '/admin/equipes', 'Equipe atualizada.', async () => {
  const id = inteiro(req.params.id);
  const { rows: [atual] } = await db.query(
    `SELECT e.*, COALESCE((SELECT array_agg(usuario_id) FROM equipe_supervisores WHERE equipe_id = e.id), '{}') AS supervisores
       FROM equipes e WHERE e.id = $1`, [id]
  );
  if (!atual) throw validacao('Equipe não encontrada.');
  const e = await lerEquipe(req.body, atual);
  const ativo = req.body.ativo === 'on';
  await nomeLivre(e.nome, id);
  await validarVoalle(req, e.voalle, atual);
  if (!ativo && (req.usuario.equipes_ids || []).includes(id)) throw validacao('Você não pode desativar uma equipe que você atende.');
  if (!e.recebe && (req.usuario.equipes_ids || []).includes(id)) {
    throw validacao('Você atende nesta equipe: se ela deixar de receber chamados, você perde o acesso à fila dela. Peça a outro administrador.');
  }
  await db.transacao(async (client) => {
    await client.query('UPDATE equipes SET nome = $1, ativo = $2, recebe_chamados = $3, voalle_abertura_automatica = $4 WHERE id = $5',
      [e.nome, ativo, e.recebe, e.voalleAuto, id]);
    await salvarSupervisores(client, id, e.supervisores);
    if (e.integrantes) await salvarIntegrantes(client, req, id, [...e.integrantes, ...e.supervisores], e.recebe);
    if (e.voalle) {
      await client.query('UPDATE equipes SET voalle_tipo_id = $1, voalle_sla_id = $2, voalle_local_id = $3 WHERE id = $4',
        [e.voalle.tipoId, e.voalle.slaId, e.voalle.localId, id]);
    }
  });
}));

// Setores não existem mais (viraram equipes na v1.55.0): o endereço antigo leva para Equipes
router.get('/setores', (req, res) => res.redirect('/admin/equipes'));

// ---------- Categorias (3 níveis: categoria › subcategoria › item) ----------

router.get('/categorias', async (req, res) => {
  const [{ rows }, equipes] = await Promise.all([
    db.query('SELECT c.*, e.nome AS equipe_nome FROM categorias c LEFT JOIN equipes e ON e.id = c.equipe_id WHERE c.excluida_em IS NULL ORDER BY c.nome'),
    listarEquipes(),
  ]);
  const filhos = (id) => rows.filter((x) => x.categoria_pai_id === id);
  const categorias = rows
    .filter((c) => !c.categoria_pai_id)
    .map((c) => ({ ...c, subcategorias: filhos(c.id).map((s) => ({ ...s, itens: filhos(s.id) })) }));
  // "Verificar vínculos": situação de cada código de matriz (services/voalle-fluxo.js > verificarMatrizes)
  const verificacao = req.query.verificar ? await voalleFluxo.verificarMatrizes(rows, { usuarioId: req.usuario.id }) : null;
  res.render('admin/categorias', { titulo: 'Cadastros – Categorias', categorias, equipes, verificacao });
});

router.post('/categorias', (req, res) => salvar(req, res, '/admin/categorias', 'Categoria criada.', async () => {
  const nome = texto(req.body.nome);
  const paiId = inteiro(req.body.categoria_pai_id);
  let equipeId = inteiro(req.body.equipe_id);
  if (!nome) throw validacao('Informe o nome.');
  if (paiId) {
    // O pai pode ser uma categoria principal (cria subcategoria) ou uma subcategoria (cria item). Item não tem filhos.
    const { rows } = await db.query(
      `SELECT c.equipe_id, c.categoria_pai_id, p.categoria_pai_id AS avo_id, COALESCE(p.equipe_id, c.equipe_id) AS equipe_raiz
         FROM categorias c LEFT JOIN categorias p ON p.id = c.categoria_pai_id WHERE c.id = $1 AND c.excluida_em IS NULL`,
      [paiId]
    );
    if (!rows.length) throw validacao('Categoria de cima inválida.');
    if (rows[0].avo_id) throw validacao('Um item não pode ter itens dentro dele (no máximo 3 níveis).');
    equipeId = rows[0].equipe_raiz; // subcategorias e itens herdam a equipe da categoria principal
  }
  await db.query('INSERT INTO categorias (nome, categoria_pai_id, equipe_id) VALUES ($1, $2, $3)', [nome, paiId, equipeId]);
}));

router.post('/categorias/:id', (req, res) => salvar(req, res, '/admin/categorias', 'Categoria atualizada.', async () => {
  const id = inteiro(req.params.id);
  const nome = texto(req.body.nome);
  if (!nome) throw validacao('Informe o nome.');
  // Códigos da Voalle: a matriz é aplicada na solicitação durante a triagem (tipo, SLA e prazo recalculados)
  const matriz = texto(req.body.voalle_matriz_codigo).slice(0, 60) || null;
  const tipoCodigo = texto(req.body.voalle_tipo_codigo).slice(0, 60) || null;
  if (tipoCodigo && !matriz) throw validacao('O código do tipo de solicitação só vale junto com o código da matriz.');
  await db.query(
    'UPDATE categorias SET nome = $1, ativo = $2, voalle_matriz_codigo = $3, voalle_tipo_codigo = $4 WHERE id = $5',
    [nome, req.body.ativo === 'on', matriz, tipoCodigo, id]
  );
  if (req.body.equipe_id !== undefined) {
    // Só categorias principais trocam de equipe; subcategorias e itens acompanham
    const equipeId = inteiro(req.body.equipe_id);
    await db.query(
      `UPDATE categorias SET equipe_id = $1
        WHERE (id = $2 AND categoria_pai_id IS NULL)
           OR categoria_pai_id = $2
           OR categoria_pai_id IN (SELECT id FROM categorias WHERE categoria_pai_id = $2)`,
      [equipeId, id]
    );
  }
}));

// Excluir categoria: leva junto as subcategorias e os itens. A categoria é só marcada (excluida_em), nunca apagada:
// some do cadastro e da triagem, o nome continua no histórico das demandas que a usaram, e a carga inicial
// (scripts/db-seed.js) não a recria. O nome fica livre para uma categoria nova.
router.post('/categorias/:id/excluir', async (req, res) => {
  const id = inteiro(req.params.id);
  const { rows: alvo } = await db.query('SELECT nome FROM categorias WHERE id = $1 AND excluida_em IS NULL', [id]);
  if (!alvo.length) return voltar(req, res, '/admin/categorias', 'erro', 'Categoria não encontrada.');
  const { rows: ids } = await db.query(
    `UPDATE categorias SET excluida_em = now(), ativo = FALSE
      WHERE excluida_em IS NULL
        AND (id = $1 OR categoria_pai_id = $1 OR categoria_pai_id IN (SELECT id FROM categorias WHERE categoria_pai_id = $1))
      RETURNING id`,
    [id]
  );
  const n = ids.length - 1;
  const extra = n > 0 ? ` (com ${n} subcategoria${n > 1 ? 's/itens' : '/item'})` : '';
  const { rowCount: usada } = await db.query(
    'SELECT 1 FROM demandas WHERE categoria_id = ANY($1::int[]) OR subcategoria_id = ANY($1::int[]) OR item_id = ANY($1::int[]) LIMIT 1',
    [ids.map((x) => x.id)]
  );
  voltar(req, res, '/admin/categorias', 'ok', `Categoria "${alvo[0].nome}" excluída${extra}.` + (usada ? ' As demandas que já a usaram continuam mostrando o nome no histórico.' : ''));
});

// ---------- Servidor (saúde: disco, memória, banco, anexos, crescimento e alertas) ----------

router.get('/servidor', async (req, res) => {
  const lim = saude.limites();
  const m = await saude.medir();
  const [cresc, alertas] = await Promise.all([saude.crescimento(m, lim), saude.ultimosAlertas()]);
  res.render('admin/servidor', { titulo: 'Servidor', m, cresc, alertas, lim, fmtGB: saude.fmtGB });
});

// Mede agora, guarda e envia os alertas que couberem (mesma rotina que roda a cada hora)
router.post('/servidor/verificar', async (req, res) => {
  const r = await saude.verificar();
  voltar(req, res, '/admin/servidor', r.alertas.length ? 'erro' : 'ok',
    r.alertas.length
      ? `Verificado: ${r.alertas.length} situação(ões) de alerta${r.enviados ? ` (${r.enviados} alerta(s) enviado(s) aos administradores)` : ' (já avisadas nas últimas 24 h)'}.`
      : 'Verificado: tudo dentro dos limites.');
});

// ---------- Backup (baixar e restaurar o .zip completo: banco + imagens) ----------

router.get('/backup', (req, res) => {
  res.render('admin/backup', {
    titulo: 'Backup', disponivel: backup.ferramentasDisponiveis(), copias: backup.listarCopias(), versao: backup.VERSAO,
    dias: Number(process.env.BACKUP_DIAS) || 30,
  });
});

router.get('/backup/baixar', async (req, res) => {
  if (!backup.ferramentasDisponiveis()) return voltar(req, res, '/admin/backup', 'erro', 'O backup pela tela só funciona com o sistema no Docker.');
  const nome = backup.nomeArquivo();
  const arquivo = path.join(os.tmpdir(), `${crypto.randomBytes(8).toString('hex')}-${nome}`);
  try {
    await backup.gerar(arquivo);
  } catch (err) {
    fs.rmSync(arquivo, { force: true });
    if (err.erroValidacao) return voltar(req, res, '/admin/backup', 'erro', err.message);
    throw err;
  }
  res.download(arquivo, nome, () => fs.rmSync(arquivo, { force: true }));
});

router.get('/backup/copias/:nome', (req, res) => {
  const arquivo = backup.caminhoCopia(req.params.nome);
  if (!arquivo) return voltar(req, res, '/admin/backup', 'erro', 'Cópia não encontrada.');
  res.download(arquivo, path.basename(arquivo));
});

// O .zip chega por fetch (public/js/backup.js): o CSRF vai no cabeçalho, porque o arquivo não passa pelo
// leitor de imagens global (src/app.js). Responde JSON.
const receberZip = multer({ dest: os.tmpdir(), limits: { fileSize: 4 * 1024 ** 3, files: 1, fields: 5 } }).single('arquivo');

router.post('/backup/restaurar', (req, res) => {
  const falhar = (status, erro) => res.status(status).json({ ok: false, erro });
  receberZip(req, res, async (errUpload) => {
    const arquivo = req.file && req.file.path;
    const limpar = () => { if (arquivo) fs.rmSync(arquivo, { force: true }); };
    try {
      if (errUpload) return falhar(400, errUpload.code === 'LIMIT_FILE_SIZE' ? 'O arquivo passa de 4 GB.' : 'Não foi possível receber o arquivo.');
      if (!backup.ferramentasDisponiveis()) return falhar(400, 'A restauração pela tela só funciona com o sistema no Docker.');
      if (!arquivo) return falhar(422, 'Escolha o arquivo .zip do backup.');
      if (texto(req.body.confirmacao).toUpperCase() !== 'RESTAURAR') return falhar(422, 'Digite RESTAURAR para confirmar.');
      await backup.restaurar(arquivo);
      req.session.destroy(() => res.json({ ok: true, destino: '/login?restaurado=1' }));
    } catch (err) {
      if (err.erroValidacao) return falhar(422, err.message);
      console.error('Restauração de backup:', err);
      falhar(500, 'A restauração falhou. Veja os logs do sistema.');
    } finally {
      limpar();
    }
  });
});

// ---------- Manutenção (lembrete periódico aos administradores, com as instruções) ----------

router.get('/manutencao', async (req, res) => {
  const cfg = await manutencao.config();
  const ignoradaEm = req.usuario.manutencao_ignorada_em ? new Date(req.usuario.manutencao_ignorada_em) : null;
  const proxima = ignoradaEm ? new Date(ignoradaEm.getTime() + cfg.dias * 24 * 60 * 60 * 1000) : null;
  res.render('admin/manutencao', { titulo: 'Manutenção', cfg, ignoradaEm, proxima, pendente: cfg.ativo && (!proxima || proxima <= new Date()) });
});

router.post('/manutencao/config', async (req, res) => {
  const erro = await manutencao.salvar({ ativo: req.body.ativo === 'on', dias: req.body.dias, pasta: req.body.pasta });
  voltar(req, res, '/admin/manutencao', erro ? 'erro' : 'ok', erro || 'Lembrete de manutenção salvo.');
});

// Ignorar: o aviso some para este admin e volta depois do intervalo configurado
router.post('/manutencao/ignorar', async (req, res) => {
  await manutencao.ignorar(req.usuario.id);
  const cfg = await manutencao.config();
  const destino = texto(req.body.voltar);
  voltar(req, res, destino.startsWith('/') && !destino.startsWith('//') ? destino : '/admin/manutencao', 'ok',
    `Lembrete de manutenção ignorado. Ele volta em ${cfg.dias} dia(s).`);
});

// A lixeira de demandas fica no Painel da equipe (/painel/excluidas); mantém o endereço antigo funcionando
router.get('/excluidas', (req, res) => res.redirect('/painel/excluidas'));

// Remove um registro do histórico de usuários excluídos
router.post('/usuarios/excluidos/:id/remover', async (req, res) => {
  const r = await db.query('DELETE FROM usuarios_excluidos WHERE id = $1', [inteiro(req.params.id)]);
  voltar(req, res, '/admin/usuarios/lixeira', r.rowCount ? 'ok' : 'erro', r.rowCount ? 'Registro removido do histórico de usuários excluídos.' : 'Registro não encontrado.');
});

// ---------- Tipos de andamento ----------

// Coluna do Kanban: quem encerra a demanda é sempre Finalizadas; os demais, Não iniciadas ou Em andamento
function etapaKanban(body) {
  if (body.encerra === 'on') return 'finalizada';
  return body.etapa === 'nao_iniciada' ? 'nao_iniciada' : 'andamento';
}

router.get('/andamentos', async (req, res) => {
  const { rows: tipos } = await db.query('SELECT * FROM tipos_andamento ORDER BY ordem, nome');
  res.render('admin/andamentos', { titulo: 'Cadastros – Tipos de andamento', tipos });
});

router.post('/andamentos', (req, res) => salvar(req, res, '/admin/andamentos', 'Tipo de andamento criado.', async () => {
  const nome = texto(req.body.nome);
  if (!nome) throw validacao('Informe o nome.');
  await db.query(
    'INSERT INTO tipos_andamento (nome, ordem, encerra, etapa) VALUES ($1, $2, $3, $4)',
    [nome, inteiro(req.body.ordem) || 0, req.body.encerra === 'on', etapaKanban(req.body)]
  );
}));

router.post('/andamentos/:id', (req, res) => salvar(req, res, '/admin/andamentos', 'Tipo de andamento atualizado.', async () => {
  const nome = texto(req.body.nome);
  if (!nome) throw validacao('Informe o nome.');
  await db.query(
    'UPDATE tipos_andamento SET nome = $1, ordem = $2, encerra = $3, ativo = $4, etapa = $5 WHERE id = $6',
    [nome, inteiro(req.body.ordem) || 0, req.body.encerra === 'on', req.body.ativo === 'on', etapaKanban(req.body), inteiro(req.params.id)]
  );
}));

module.exports = router;
