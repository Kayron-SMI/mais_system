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

async function contarRespostas(id, pesquisa) {
  const { rows: [r] } = await db.query('SELECT COUNT(*)::int AS n FROM formulario_respostas WHERE formulario_id = $1 AND pesquisa = $2', [id, pesquisa]);
  return r.n;
}

// Dados comuns das abas (cabeçalho com título, link e abas). qtdRespostas = respostas da pesquisa atual.
async function base(req, aba) {
  const f = req.formulario;
  return { titulo: `${f.titulo} – Formulários`, f, aba, link: F.linkPublico(req, f.token), qtdRespostas: await contarRespostas(f.id, f.pesquisa_atual) };
}

// Pesquisa que a tela mostra (?pesquisa=N; padrão: a atual) e a lista para o seletor. Pesquisa antiga (ou a atual já
// concluída) é só leitura: excluir respostas mudaria um resultado que já foi guardado.
async function pesquisaDaTela(req) {
  const f = req.formulario;
  const concluidas = await F.listarPesquisas(f.id);
  const opcoes = concluidas.map((p) => ({ numero: p.numero, iniciada_em: p.iniciada_em, concluida_em: p.concluida_em }));
  if (!opcoes.some((o) => o.numero === f.pesquisa_atual)) opcoes.push({ numero: f.pesquisa_atual, iniciada_em: f.pesquisa_iniciada_em || f.criado_em, concluida_em: f.concluido_em || null });
  const pedida = inteiro(req.query.pesquisa);
  const vista = opcoes.find((o) => o.numero === pedida) || opcoes.find((o) => o.numero === f.pesquisa_atual) || opcoes[opcoes.length - 1];
  return {
    pesquisas: opcoes,
    pesquisa: { ...vista, atual: vista.numero === f.pesquisa_atual, editavel: vista.numero === f.pesquisa_atual && !f.concluido_em },
  };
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
    [req.body.aceitando === 'on' && !req.formulario.concluido_em, exigeLogin, exigeLogin && req.body.uma_resposta === 'on', texto(req.body.mensagem_final).slice(0, 2000), req.formulario.id]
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

async function lerRespostas(formularioId, pesquisa, { limite, offset } = {}) {
  const { rows } = await db.query(
    `SELECT r.id, r.respostas, r.criada_em, u.nome AS usuario_nome, u.email AS usuario_email, eq.nome AS usuario_equipe
       FROM formulario_respostas r LEFT JOIN usuarios u ON u.id = r.usuario_id LEFT JOIN equipes eq ON eq.id = u.equipe_id
      WHERE r.formulario_id = $1 AND r.pesquisa = $2 ORDER BY r.criada_em DESC, r.id DESC
      ${limite ? 'LIMIT $3 OFFSET $4' : ''}`,
    limite ? [formularioId, pesquisa, limite, offset] : [formularioId, pesquisa]
  );
  return rows;
}

router.get('/:id/respostas', acesso(), async (req, res) => {
  const [dados, sel] = await Promise.all([base(req, 'respostas'), pesquisaDaTela(req)]);
  const qtdVista = sel.pesquisa.atual ? dados.qtdRespostas : await contarRespostas(req.formulario.id, sel.pesquisa.numero);
  const paginas = Math.max(1, Math.ceil(qtdVista / POR_PAGINA));
  const pagina = Math.min(paginas, Math.max(1, inteiro(req.query.pagina) || 1));
  const respostas = await lerRespostas(req.formulario.id, sel.pesquisa.numero, { limite: POR_PAGINA, offset: (pagina - 1) * POR_PAGINA });
  const perguntas = req.formulario.campos.filter((c) => F.TIPOS[c.tipo] && F.TIPOS[c.tipo].resposta);
  res.render('formularios/respostas', { ...dados, ...sel, qtdVista, respostas, perguntas, pagina, paginas, porPagina: POR_PAGINA, textoResposta: F.textoResposta });
});

// Planilha (CSV com ; e BOM, abre direto no Excel)
router.get('/:id/respostas.csv', acesso(), async (req, res) => {
  const f = req.formulario;
  const perguntas = f.campos.filter((c) => F.TIPOS[c.tipo] && F.TIPOS[c.tipo].resposta);
  const { pesquisa } = await pesquisaDaTela(req);
  const respostas = await lerRespostas(f.id, pesquisa.numero);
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
  const nome = `respostas-${f.id}${f.pesquisa_atual > 1 || f.concluido_em ? `-pesquisa-${pesquisa.numero}` : ''}-${new Date().toISOString().slice(0, 10)}.csv`;
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.attachment(nome);
  res.send('﻿' + [cabecalho, ...linhas].map((l) => l.map(cel).join(';')).join('\r\n'));
});

// Só respostas da pesquisa atual e enquanto ela não foi concluída (o resultado guardado não muda)
const CONCLUIDA = 'A pesquisa foi concluída: as respostas ficam guardadas como estão. Para receber outras, use Reabrir para nova pesquisa.';

router.post('/:id/respostas/:rid/excluir', acesso(), async (req, res) => {
  const f = req.formulario;
  if (f.concluido_em) return voltar(req, res, `/formularios/${f.id}/respostas`, 'erro', CONCLUIDA);
  const r = await db.query('DELETE FROM formulario_respostas WHERE id = $1 AND formulario_id = $2 AND pesquisa = $3', [inteiro(req.params.rid), f.id, f.pesquisa_atual]);
  voltar(req, res, `/formularios/${f.id}/respostas`, r.rowCount ? 'ok' : 'erro', r.rowCount ? 'Resposta excluída.' : 'Só dá para excluir respostas da pesquisa atual.');
});

router.post('/:id/respostas/excluir-todas', acesso({ dono: true }), async (req, res) => {
  const f = req.formulario;
  if (f.concluido_em) return voltar(req, res, `/formularios/${f.id}/respostas`, 'erro', CONCLUIDA);
  const r = await db.query('DELETE FROM formulario_respostas WHERE formulario_id = $1 AND pesquisa = $2', [f.id, f.pesquisa_atual]);
  voltar(req, res, `/formularios/${f.id}/respostas`, 'ok', `${r.rowCount} resposta(s) da pesquisa atual excluída(s).`);
});

// ---------- Pesquisas: concluir e reabrir ----------

router.post('/:id/concluir', acesso(), async (req, res) => {
  const f = req.formulario;
  const r = await F.concluir(req.usuario, f.id);
  if (r.erro) return voltar(req, res, `/formularios/${f.id}/resumo`, 'erro', r.erro);
  voltar(req, res, `/formularios/${f.id}/evolucao`, 'ok',
    `Pesquisa ${r.numero} concluída com ${r.respostas} resposta(s). O resultado está guardado aqui na Evolução e o formulário parou de aceitar respostas.`);
});

router.post('/:id/reabrir', acesso(), async (req, res) => {
  const f = req.formulario;
  const r = await F.reabrir(f.id);
  if (r.erro) return voltar(req, res, `/formularios/${f.id}/resumo`, 'erro', r.erro);
  voltar(req, res, `/formularios/${f.id}/resumo`, 'ok',
    `Pesquisa ${r.numero} aberta: a contagem começou do zero e o formulário voltou a aceitar respostas (mesmo link). As pesquisas anteriores estão na aba Evolução.`);
});

// ---------- Evolução (comparação das pesquisas concluídas) ----------

router.get('/:id/evolucao', acesso(), async (req, res) => {
  const f = req.formulario;
  const [dados, pesquisas] = await Promise.all([base(req, 'evolucao'), F.listarPesquisas(f.id)]);
  const ev = F.montarEvolucao(pesquisas, { ver: texto(req.query.ver) || 'geral', a: inteiro(req.query.a), b: inteiro(req.query.b) });
  const num = (v, casas = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
  const formato = (v) => (ev.notaMax ? `${num(v)} de ${ev.notaMax}` : `${num(v, 0)}%`);
  const rotulo = (p) => `P${p.numero} · ${new Date(p.concluida_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit' })}`;
  const svgLinha = ev.serie.length
    ? graficos.linhas(ev.serie.map((p) => ({ rotulo: rotulo(p), valor: p.valor, numero: p.numero })), [{ chave: 'valor', nome: ev.verNome, classe: 's1' }],
      `${ev.verNome} em cada pesquisa`, {
        topo: ev.escala, passo: ev.escala <= 5 ? 1 : ev.escala <= 10 ? 2 : ev.escala / 4, formato,
        dica: (d) => `Pesquisa ${d.numero} (${d.rotulo.split(' · ')[1]})`,
      })
    : '';
  const svgRespostas = pesquisas.length
    ? graficos.colunas(pesquisas.map((p) => ({ rotulo: rotulo(p), respostas: p.respostas })), [{ chave: 'respostas', nome: 'Respostas', classe: 's1' }], 'Respostas em cada pesquisa', 'resposta(s)')
    : '';
  res.render('formularios/evolucao', { ...dados, pesquisas, ev, svgLinha, svgRespostas });
});

// ---------- Resumo (dashboard) ----------

router.get('/:id/resumo', acesso(), async (req, res) => {
  const f = req.formulario;
  const [dados, sel] = await Promise.all([base(req, 'resumo'), pesquisaDaTela(req)]);
  const [respostas, serie] = await Promise.all([lerRespostas(f.id, sel.pesquisa.numero), F.porDia(f.id, sel.pesquisa.numero, sel.pesquisa.concluida_em)]);
  const agora = Date.now();
  const indicadores = {
    total: respostas.length,
    semana: respostas.filter((r) => agora - new Date(r.criada_em).getTime() <= 7 * 864e5).length,
    primeira: respostas.length ? respostas[respostas.length - 1].criada_em : null,
    ultima: respostas.length ? respostas[0].criada_em : null,
  };
  const svgDias = graficos.colunas(serie, [{ chave: 'respostas', nome: 'Respostas', classe: 's1' }], `Respostas por dia nos ${sel.pesquisa.concluida_em ? 'últimos 30 dias da pesquisa' : 'últimos 30 dias'}`, 'resposta(s)');
  const resumo = F.resumir(f.campos, respostas);
  // Indicadores por tópico (perguntas de nota com tópico), com "Separar por" (?separar=equipe ou id de uma pergunta de escolha)
  const topicos = F.resumirTopicos(f.campos, respostas, { separar: texto(req.query.separar) || null, exigeLogin: f.exige_login });
  res.render('formularios/resumo', { ...dados, ...sel, indicadores, serie, svgDias, resumo, notas: F.resumirNotas(resumo), topicos });
});

module.exports = router;
