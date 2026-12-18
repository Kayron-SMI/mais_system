// Formulários (função liberada no cadastro do usuário): lista, editor, respostas, resumo e configurações.
// Cada pessoa vê só os formulários que criou e os que foram compartilhados com ela (nem o admin vê os dos outros).
// O formulário público (sem login, a menos que exija) fica em src/routes/formulario-publico.js.
const express = require('express');
const db = require('../db');
const graficos = require('../services/graficos');
const { validarImagens } = require('../services/anexos');
const F = require('../services/formularios');
const { inteiro, texto, FUNCOES, sqlTemFuncao } = require('../helpers');

const router = express.Router();
router.use(express.json({ limit: '1mb' }));

function voltar(req, res, destino, tipo, msg) {
  req.session.flash = { tipo, msg };
  res.redirect(destino);
}
const querJson = (req) => req.get('x-resposta') === 'json';

// Carrega o formulário da rota (:id) e confere o acesso; dono = só o dono pode
function acesso({ dono = false } = {}) {
  return async (req, res, next) => {
    const f = await F.carregar(req.usuario, inteiro(req.params.id));
    if (!f || (dono && !f.sou_dono)) {
      if (querJson(req)) return res.status(404).json({ ok: false, erro: 'Formulário não encontrado.' });
      return voltar(req, res, '/formularios', 'erro', dono && f ? 'Só o dono do formulário pode fazer isso.' : 'Formulário não encontrado.');
    }
    req.formulario = f;
    next();
  };
}

async function contarRespostas(id) {
  const { rows: [r] } = await db.query('SELECT COUNT(*)::int AS n FROM formulario_respostas WHERE formulario_id = $1', [id]);
  return r.n;
}

// Dados comuns das abas (cabeçalho com título, link e abas)
async function base(req, aba) {
  const f = req.formulario;
  return { titulo: `${f.titulo} – Formulários`, f, aba, link: F.linkPublico(req, f.token), qtdRespostas: await contarRespostas(f.id) };
}

// ---------- Lista ----------

router.get('/', async (req, res) => {
  const formularios = await F.listar(req.usuario);
  res.render('formularios/lista', {
    titulo: 'Formulários', formularios, links: Object.fromEntries(formularios.map((f) => [f.id, F.linkPublico(req, f.token)])),
  });
});

router.post('/', async (req, res) => {
  const id = await F.criar(req.usuario);
  res.redirect(`/formularios/${id}`);
});

// ---------- Editor (aba Perguntas) ----------

router.get('/:id', acesso(), async (req, res) => {
  res.render('formularios/editor', { ...(await base(req, 'perguntas')), tipos: F.TIPOS, limites: F.LIMITES });
});

// Salvamento automático do editor (JSON)
router.post('/:id/salvar', acesso(), async (req, res) => {
  const campos = await F.salvarDefinicao(req.formulario.id, req.body || {});
  res.json({ ok: true, campos });
});

// Imagem (banner ou bloco de imagem): multipart "imagens" (lido pelo middleware global), responde JSON
router.post('/:id/imagem', acesso(), async (req, res) => {
  const erro = validarImagens(req) || (!(req.files || []).length ? 'Escolha uma imagem.' : null);
  if (erro) return res.status(422).json({ ok: false, erro });
  const imagemId = await F.gravarImagem(req.formulario.id, req.files[0]);
  if (req.body.banner === '1') {
    await db.query('UPDATE formularios SET banner_id = $1, atualizado_em = now() WHERE id = $2', [imagemId, req.formulario.id]);
  }
  res.json({ ok: true, imagemId, url: `/f/${req.formulario.token}/img/${imagemId}` });
});

router.post('/:id/banner/remover', acesso(), async (req, res) => {
  await db.query('UPDATE formularios SET banner_id = NULL, atualizado_em = now() WHERE id = $1', [req.formulario.id]);
  res.json({ ok: true });
});

// ---------- Configurações ----------

router.get('/:id/configuracoes', acesso(), async (req, res) => {
  const f = req.formulario;
  const [{ rows: compartilhados }, { rows: candidatos }] = await Promise.all([
    db.query(`SELECT u.id, u.nome, u.email FROM formulario_compartilhamentos c JOIN usuarios u ON u.id = c.usuario_id
               WHERE c.formulario_id = $1 ORDER BY u.nome`, [f.id]),
    db.query(`SELECT u.id, u.nome FROM usuarios u
               WHERE u.ativo AND u.excluido_em IS NULL AND ${sqlTemFuncao('formularios', 'u')} AND u.id <> $2
                 AND NOT EXISTS (SELECT 1 FROM formulario_compartilhamentos c WHERE c.formulario_id = $1 AND c.usuario_id = u.id)
               ORDER BY u.nome`, [f.id, f.dono_id]),
  ]);
  res.render('formularios/configuracoes', { ...(await base(req, 'configuracoes')), compartilhados, candidatos, funcao: FUNCOES.formularios });
});

router.post('/:id/configuracoes', acesso(), async (req, res) => {
  const exigeLogin = req.body.exige_login === 'on';
  await db.query(
    `UPDATE formularios SET aceitando = $1, exige_login = $2, uma_resposta = $3, mensagem_final = $4, atualizado_em = now() WHERE id = $5`,
    [req.body.aceitando === 'on', exigeLogin, exigeLogin && req.body.uma_resposta === 'on', texto(req.body.mensagem_final).slice(0, 2000), req.formulario.id]
  );
  voltar(req, res, `/formularios/${req.formulario.id}/configuracoes`, 'ok', 'Configurações salvas.');
});

router.post('/:id/compartilhar', acesso({ dono: true }), async (req, res) => {
  const uid = inteiro(req.body.usuario_id);
  const { rows: [u] } = await db.query(
    `SELECT id, nome FROM usuarios WHERE id = $1 AND ativo AND excluido_em IS NULL AND ${sqlTemFuncao('formularios')} AND id <> $2`,
    [uid, req.formulario.dono_id]
  );
  if (!u) return voltar(req, res, `/formularios/${req.formulario.id}/configuracoes`, 'erro', 'Escolha uma pessoa que tenha a função Formulários liberada.');
  await db.query('INSERT INTO formulario_compartilhamentos (formulario_id, usuario_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.formulario.id, u.id]);
  voltar(req, res, `/formularios/${req.formulario.id}/configuracoes`, 'ok', `Formulário compartilhado com ${u.nome}.`);
});

router.post('/:id/compartilhar/:uid/remover', acesso({ dono: true }), async (req, res) => {
  await db.query('DELETE FROM formulario_compartilhamentos WHERE formulario_id = $1 AND usuario_id = $2', [req.formulario.id, inteiro(req.params.uid)]);
  voltar(req, res, `/formularios/${req.formulario.id}/configuracoes`, 'ok', 'Compartilhamento removido.');
});

router.post('/:id/novo-link', acesso({ dono: true }), async (req, res) => {
  await db.query('UPDATE formularios SET token = $1, atualizado_em = now() WHERE id = $2', [F.novoToken(), req.formulario.id]);
  voltar(req, res, `/formularios/${req.formulario.id}/configuracoes`, 'ok', 'Link novo gerado. O link antigo não abre mais o formulário.');
});

router.post('/:id/duplicar', acesso(), async (req, res) => {
  const id = await F.duplicar(req.usuario, req.formulario);
  voltar(req, res, `/formularios/${id}`, 'ok', 'Cópia criada (sem as respostas). Você é o dono da cópia.');
});

router.post('/:id/excluir', acesso({ dono: true }), async (req, res) => {
  await F.excluir(req.formulario.id);
  voltar(req, res, '/formularios', 'ok', `Formulário "${req.formulario.titulo}" excluído, com as respostas.`);
});

// ---------- Respostas ----------

const POR_PAGINA = 50;

async function lerRespostas(formularioId, { limite, offset } = {}) {
  const { rows } = await db.query(
    `SELECT r.id, r.respostas, r.criada_em, u.nome AS usuario_nome, u.email AS usuario_email, eq.nome AS usuario_equipe
       FROM formulario_respostas r LEFT JOIN usuarios u ON u.id = r.usuario_id LEFT JOIN equipes eq ON eq.id = u.equipe_id
      WHERE r.formulario_id = $1 ORDER BY r.criada_em DESC, r.id DESC
      ${limite ? 'LIMIT $2 OFFSET $3' : ''}`,
    limite ? [formularioId, limite, offset] : [formularioId]
  );
  return rows;
}

router.get('/:id/respostas', acesso(), async (req, res) => {
  const dados = await base(req, 'respostas');
  const paginas = Math.max(1, Math.ceil(dados.qtdRespostas / POR_PAGINA));
  const pagina = Math.min(paginas, Math.max(1, inteiro(req.query.pagina) || 1));
  const respostas = await lerRespostas(req.formulario.id, { limite: POR_PAGINA, offset: (pagina - 1) * POR_PAGINA });
  const perguntas = req.formulario.campos.filter((c) => F.TIPOS[c.tipo] && F.TIPOS[c.tipo].resposta);
  res.render('formularios/respostas', { ...dados, respostas, perguntas, pagina, paginas, porPagina: POR_PAGINA, textoResposta: F.textoResposta });
});

// Planilha (CSV com ; e BOM, abre direto no Excel)
router.get('/:id/respostas.csv', acesso(), async (req, res) => {
  const f = req.formulario;
  const perguntas = f.campos.filter((c) => F.TIPOS[c.tipo] && F.TIPOS[c.tipo].resposta);
  const respostas = await lerRespostas(f.id);
  const cel = (v) => {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // evita fórmula ao abrir no Excel
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const fmt = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const cabecalho = ['Enviada em', ...(f.exige_login ? ['Respondente', 'E-mail'] : []), ...perguntas.map((c) => c.titulo || 'Pergunta sem título')];
  const linhas = respostas.reverse().map((r) => [
    fmt(r.criada_em), ...(f.exige_login ? [r.usuario_nome || '', r.usuario_email || ''] : []),
    ...perguntas.map((c) => F.textoResposta(c, r.respostas[c.id])),
  ]);
  const nome = `respostas-${f.id}-${new Date().toISOString().slice(0, 10)}.csv`;
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.attachment(nome);
  res.send('﻿' + [cabecalho, ...linhas].map((l) => l.map(cel).join(';')).join('\r\n'));
});

router.post('/:id/respostas/:rid/excluir', acesso(), async (req, res) => {
  await db.query('DELETE FROM formulario_respostas WHERE id = $1 AND formulario_id = $2', [inteiro(req.params.rid), req.formulario.id]);
  voltar(req, res, `/formularios/${req.formulario.id}/respostas`, 'ok', 'Resposta excluída.');
});

router.post('/:id/respostas/excluir-todas', acesso({ dono: true }), async (req, res) => {
  const r = await db.query('DELETE FROM formulario_respostas WHERE formulario_id = $1', [req.formulario.id]);
  voltar(req, res, `/formularios/${req.formulario.id}/respostas`, 'ok', `${r.rowCount} resposta(s) excluída(s).`);
});

// ---------- Resumo (dashboard) ----------

router.get('/:id/resumo', acesso(), async (req, res) => {
  const f = req.formulario;
  const [dados, respostas, serie] = await Promise.all([base(req, 'resumo'), lerRespostas(f.id), F.porDia(f.id)]);
  const agora = Date.now();
  const indicadores = {
    total: respostas.length,
    semana: respostas.filter((r) => agora - new Date(r.criada_em).getTime() <= 7 * 864e5).length,
    primeira: respostas.length ? respostas[respostas.length - 1].criada_em : null,
    ultima: respostas.length ? respostas[0].criada_em : null,
  };
  const svgDias = graficos.colunas(serie, [{ chave: 'respostas', nome: 'Respostas', classe: 's1' }], 'Respostas por dia nos últimos 30 dias', 'resposta(s)');
  const resumo = F.resumir(f.campos, respostas);
  // Indicadores por tópico (perguntas de nota com tópico), com "Separar por" (?separar=equipe ou id de uma pergunta de escolha)
  const topicos = F.resumirTopicos(f.campos, respostas, { separar: texto(req.query.separar) || null, exigeLogin: f.exige_login });
  res.render('formularios/resumo', { ...dados, indicadores, serie, svgDias, resumo, notas: F.resumirNotas(resumo), topicos });
});

module.exports = router;
