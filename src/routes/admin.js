// Administração: cadastros (usuários, perfis de acesso, equipes, setores, categorias, tipos de andamento), servidor,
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
const { PERFIS, GRUPOS_FUNCOES, AREAS_ADMIN, temFuncao, areaAdminInicial, perfilLegado, inteiro, texto, cpfValido } = require('../helpers');

const router = express.Router();
// Cada área (/admin/<area>) exige a sua função. /admin/excluidas só redireciona (o painel confere o acesso).
const FUNCAO_DA_AREA = Object.fromEntries(AREAS_ADMIN);
router.use((req, res, next) => {
  const area = req.path.split('/')[1] || '';
  if (area === '' || area === 'excluidas') return next();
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

const listarEquipes = async () => (await db.query('SELECT * FROM equipes ORDER BY nome')).rows;

router.get('/', (req, res) => {
  const destino = areaAdminInicial(req.usuario);
  return destino ? res.redirect(destino) : negar(res);
});

// ---------- Usuários ----------

router.get('/usuarios', async (req, res) => {
  const [{ rows: usuarios }, { rows: setores }, equipes] = await Promise.all([
    db.query(`SELECT u.*, s.nome AS setor_nome, e.nome AS equipe_nome, p.nome AS perfil_nome FROM usuarios u
                LEFT JOIN setores s ON s.id = u.setor_id LEFT JOIN equipes e ON e.id = u.equipe_id
                LEFT JOIN perfis_acesso p ON p.id = u.perfil_id
               WHERE u.excluido_em IS NULL
               ORDER BY u.ativo DESC, u.nome`),
    db.query('SELECT * FROM setores ORDER BY nome'),
    listarEquipes(),
  ]);
  const semCpf = usuarios.filter((u) => u.ativo && !u.cpf);
  res.render('admin/usuarios', { titulo: 'Cadastros – Usuários', usuarios, setores, equipes, perfisAcesso: await perfis.listar(), grupos: GRUPOS_FUNCOES, semCpf });
});

// Lixeira de usuários (submenu próprio): quem pode voltar e o registro de quem foi excluído de vez
router.get('/usuarios/lixeira', async (req, res) => {
  const { rows: lixeiraUsuarios } = await db.query(
    `SELECT u.id, u.nome, u.email_original, COALESCE(p.nome, u.perfil) AS perfil, u.excluido_em, e.nome AS equipe_nome, x.nome AS excluido_por_nome
       FROM usuarios u LEFT JOIN equipes e ON e.id = u.equipe_id LEFT JOIN usuarios x ON x.id = u.excluido_por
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
    setorId: inteiro(body.setor_id),
    equipeId: inteiro(body.equipe_id),
    senha: body.senha || '',
  };
  if (!u.nome) throw validacao('Informe o nome.');
  if (!EMAIL_RE.test(u.email)) throw validacao('E-mail inválido.');
  if (!cpfValido(u.cpf)) throw validacao(`CPF inválido para ${u.nome}. O CPF é obrigatório: identifica a pessoa na Voalle.`);
  const perfil = u.perfilId ? await perfis.buscar(db, u.perfilId) : null;
  if (!perfil) throw validacao('Escolha o perfil de acesso.');
  u.perfil = perfil;
  if (perfil.funcoes.includes('atendimento')) {
    if (!u.equipeId) throw validacao(`O perfil ${perfil.nome} atende demandas: escolha a equipe que ${u.nome} atende (ex.: Sistemas (T.I) ou Marketing).`);
    const { rows } = await db.query('SELECT 1 FROM equipes WHERE id = $1', [u.equipeId]);
    if (!rows.length) throw validacao('Equipe inválida.');
  } else {
    u.equipeId = null; // perfil que não atende demandas não tem equipe
  }
  if (u.senha && u.senha.length < 8) throw validacao('A senha precisa ter pelo menos 8 caracteres.');
  return u;
}

router.post('/usuarios', (req, res) => salvar(req, res, '/admin/usuarios', 'Usuário criado.', async () => {
  const u = await lerUsuario(req.body);
  if (!u.senha) throw validacao('Informe a senha inicial.');
  await db.query(
    `INSERT INTO usuarios (nome, email, cpf, perfil, perfil_id, setor_id, equipe_id, senha_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [u.nome, u.email, u.cpf, perfilLegado(u.perfil.funcoes), u.perfil.id, u.setorId, u.equipeId, await bcrypt.hash(u.senha, 10)]
  );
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
      `UPDATE usuarios SET nome = $1, email = $2, perfil = $3, perfil_id = $4, setor_id = $5, equipe_id = $6, ativo = $7,
              voalle_pessoa_id = CASE WHEN cpf IS DISTINCT FROM $8 THEN NULL ELSE voalle_pessoa_id END,
              cpf = $8, senha_hash = COALESCE($10, senha_hash)
        WHERE id = $9 AND excluido_em IS NULL`,
      [u.nome, u.email, perfilLegado(u.perfil.funcoes), u.perfil.id, u.setorId, u.equipeId, ativo, u.cpf, id, senhaHash]
    );
    await perfis.garantirAdministrador(client);
  });
}));

// ---------- Lixeira de usuários ----------
// Excluir: move para a lixeira. O usuário perde o acesso na hora e some das listas; e-mail e CPF ficam livres
//   (guardados em email_original/cpf_original) e as demandas em que era o responsável voltam para "Sem atendente".
// Restaurar: volta como estava (se o e-mail e o CPF ainda estiverem livres).
// Excluir do histórico: sem nenhum registro ligado, o cadastro é apagado; com histórico, fica só o nome.

async function usuarioNaLixeira(client, id) {
  const { rows: [u] } = await client.query(
    `SELECT u.*, e.nome AS equipe_nome, p.nome AS perfil_nome FROM usuarios u LEFT JOIN equipes e ON e.id = u.equipe_id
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
    // Perfil que deixa de atender demandas: os usuários dele ficam sem equipe
    if (!p.funcoes.includes('atendimento')) await client.query('UPDATE usuarios SET equipe_id = NULL WHERE perfil_id = $1', [id]);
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
            (SELECT count(*) FROM usuarios u WHERE u.equipe_id = e.id AND u.ativo)::int AS qtd_atendentes,
            (SELECT count(*) FROM demandas d WHERE d.equipe_id = e.id AND NOT d.encerrada AND d.excluida_em IS NULL)::int AS qtd_abertas
       FROM equipes e ORDER BY e.ativo DESC, e.nome`
  );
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
  res.render('admin/equipes', { titulo: 'Cadastros – Equipes', equipes, voalleListas, voalleErro });
});

// Tipo/SLA alternativos da equipe na Voalle: usados só se a abertura simplificada não estiver parametrizada no ERP
router.post('/equipes/:id/voalle', (req, res) => salvar(req, res, '/admin/equipes', 'Configuração da Voalle salva.', async () => {
  const id = inteiro(req.params.id);
  const tipoId = inteiro(req.body.voalle_tipo_id);
  const slaId = inteiro(req.body.voalle_sla_id);
  const localId = inteiro(req.body.voalle_local_id);
  if (tipoId || slaId) {
    if (!voalle.estaConfigurada()) throw validacao('A integração com a Voalle não está configurada no .env.');
    if (!tipoId || !slaId) throw validacao('Informe o tipo de solicitação e o SLA juntos (ou deixe os dois vazios).');
    const ctx = { usuarioId: req.usuario.id };
    const [tipos, slas] = await Promise.all([voalle.listarTiposSolicitacao(ctx), voalle.listarSlas(ctx)]);
    if (!tipos.some((tp) => tp.id === tipoId)) throw validacao('Tipo de solicitação não encontrado na Voalle.');
    const sla = slas.find((s) => s.id === slaId);
    if (!sla) throw validacao('SLA não encontrado na Voalle.');
    if (sla.manual) throw validacao('O SLA Manual exige prazo, que só existe depois da triagem. Escolha outro SLA.');
  }
  await db.query(
    'UPDATE equipes SET voalle_tipo_id = $1, voalle_sla_id = $2, voalle_local_id = $3 WHERE id = $4',
    [tipoId, slaId, localId, id]
  );
}));

router.post('/equipes', (req, res) => salvar(req, res, '/admin/equipes', 'Equipe criada.', async () => {
  const nome = texto(req.body.nome);
  if (!nome) throw validacao('Informe o nome da equipe.');
  await db.query('INSERT INTO equipes (nome) VALUES ($1)', [nome]);
}));

router.post('/equipes/:id', (req, res) => salvar(req, res, '/admin/equipes', 'Equipe atualizada.', async () => {
  const id = inteiro(req.params.id);
  const nome = texto(req.body.nome);
  const ativo = req.body.ativo === 'on';
  if (!nome) throw validacao('Informe o nome da equipe.');
  if (!ativo && id === req.usuario.equipe_id) throw validacao('Você não pode desativar a sua própria equipe.');
  await db.query('UPDATE equipes SET nome = $1, ativo = $2 WHERE id = $3', [nome, ativo, id]);
}));

// ---------- Setores ----------

router.get('/setores', async (req, res) => {
  const { rows: setores } = await db.query(
    `SELECT s.*, (SELECT count(*) FROM usuarios u WHERE u.setor_id = s.id AND u.excluido_em IS NULL)::int AS qtd_usuarios
       FROM setores s ORDER BY s.ativo DESC, s.nome`
  );
  res.render('admin/setores', { titulo: 'Cadastros – Setores', setores });
});

router.post('/setores', (req, res) => salvar(req, res, '/admin/setores', 'Setor criado.', async () => {
  const nome = texto(req.body.nome);
  if (!nome) throw validacao('Informe o nome do setor.');
  await db.query('INSERT INTO setores (nome, voalle_abertura_automatica) VALUES ($1, $2)', [nome, req.body.voalle_abertura_automatica === 'on']);
}));

router.post('/setores/:id', (req, res) => salvar(req, res, '/admin/setores', 'Setor atualizado.', async () => {
  const nome = texto(req.body.nome);
  if (!nome) throw validacao('Informe o nome do setor.');
  await db.query('UPDATE setores SET nome = $1, ativo = $2, voalle_abertura_automatica = $3 WHERE id = $4',
    [nome, req.body.ativo === 'on', req.body.voalle_abertura_automatica === 'on', inteiro(req.params.id)]);
}));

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
