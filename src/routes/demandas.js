const express = require('express');
const db = require('../db');
const email = require('../services/email');
const voalleFluxo = require('../services/voalle-fluxo');
const voalle = require('../services/voalle');
const { registrarEvento, listarEventos } = require('../services/eventos');
const {
  buscarDemanda, listarDemandas, contarDemandas, paginacao, listarEquipe, listarEquipesAtivas, listarTiposAndamento, arvoreCategorias, statusInicial,
} = require('../services/demandas');
const { negar, exigirFuncao } = require('../middleware/auth');
const { salvarAnexos, validarImagens } = require('../services/anexos');
const { moverParaLixeira } = require('../services/lixeira');
const preferencias = require('../services/preferencias');
const lembretes = require('../services/lembretes');
const checklist = require('../services/checklist');
const { podeAtender, podeAcompanhar, podeTransferir, editaDados, veInternos, ehEquipe, temFuncao, sqlTemFuncao, fmtData, fmtDataHora, inteiro, texto, triagemFeita } = require('../helpers');

const router = express.Router();

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;

function voltarComMensagem(req, res, id, tipo, msg) {
  req.session.flash = { tipo, msg };
  res.redirect(`/demandas/${id}`);
}

// Acrescenta o resultado da sincronização com a Voalle à mensagem exibida
function comVoalle(msg, sync) {
  if (!sync) return msg;
  if (sync.ok) return sync.msg ? `${msg} Voalle: ${sync.msg}` : msg;
  return `${msg} ⚠️ Voalle não foi atualizada: ${sync.msg}`;
}

// Carrega a demanda e confere o acesso:
// - dono (solicitante) sempre vê a sua;
// - membros da equipe destino veem e atendem (outras equipes, inclusive o admin, não);
// - quem tem a função "Ver todas as demandas" vê e comenta em qualquer equipe, sem atender;
// - o supervisor vê e comenta as demandas que as equipes dele recebem e as que os membros delas abrem;
// - com { atender: true }, só a equipe destino.
async function carregar(req, res, { atender = false } = {}) {
  const id = inteiro(req.params.id);
  const demanda = id ? await buscarDemanda(id) : null;
  if (!demanda) {
    res.status(404).render('erro', { titulo: 'Demanda não encontrada', mensagem: 'Esta demanda não existe.' });
    return null;
  }
  const equipe = podeAtender(req.usuario, demanda);
  const dono = demanda.solicitante_id === req.usuario.id;
  if (atender ? !equipe : !(equipe || dono || podeAcompanhar(req.usuario, demanda))) {
    negar(res);
    return null;
  }
  return demanda;
}

// Registra o evento e as imagens enviadas no mesmo formulário (tudo ou nada)
async function registrarComImagens(req, executor, { demandaId, tipo, texto: txt, interno = false, dados = null }) {
  const arquivos = req.files || [];
  const evento = await registrarEvento(executor, {
    demandaId, autorId: req.usuario.id, tipo, texto: txt, interno, dados, qtdImagens: arquivos.length,
  });
  if (arquivos.length) await salvarAnexos(executor, { eventoId: evento.id, demandaId, arquivos, body: req.body });
  return evento;
}

function qtdImagensMsg(req) {
  const n = (req.files || []).length;
  return n ? ' (' + n + (n > 1 ? ' imagens' : ' imagem') + ')' : '';
}

// ---------- Solicitante ----------

// Atendente/admin também pode registrar um ATENDIMENTO dele: informa quem pediu (cadastrado ou de fora) e a equipe
// dessa pessoa, fica como responsável e escolhe se vai para a Voalle ("Enviar para a Voalle" desmarcado = só no sistema).
// forcar: quem acompanha com "Editar dados das demandas" também escolhe o solicitante (Alterar solicitante)
async function opcoesAtendimento(usuario, { forcar = false } = {}) {
  if (!forcar && !ehEquipe(usuario)) return { pessoas: [], equipesSol: [] };
  const [pessoas, equipesSol] = await Promise.all([
    db.query('SELECT id, nome, equipe_id FROM usuarios WHERE ativo AND excluido_em IS NULL ORDER BY nome'),
    listarEquipesAtivas(),
  ]);
  return { pessoas: pessoas.rows, equipesSol };
}

// Quem atende em cada equipe ativa: para "Encaminhar para" na abertura ({ equipeId: [{ id, nome }] })
async function atendentesPorEquipe() {
  const { rows } = await db.query(
    `SELECT ue.equipe_id, u.id, u.nome FROM usuario_equipes ue
       JOIN usuarios u ON u.id = ue.usuario_id JOIN equipes e ON e.id = ue.equipe_id AND e.ativo
      WHERE u.ativo AND u.excluido_em IS NULL AND ${sqlTemFuncao('atendimento', 'u')}
      ORDER BY u.nome`
  );
  const mapa = {};
  for (const r of rows) (mapa[r.equipe_id] = mapa[r.equipe_id] || []).push({ id: r.id, nome: r.nome });
  return mapa;
}

async function telaNova(req, res, status, erro, valores) {
  const [equipes, { pessoas, equipesSol }, atendentes] = await Promise.all([
    listarEquipesAtivas({ recebem: true }), opcoesAtendimento(req.usuario), atendentesPorEquipe(),
  ]);
  res.status(status).render('demanda-nova', { titulo: 'Abrir chamado', erro, valores, equipes, pessoas, equipesSol, atendentes });
}

// Abrir chamado (e registrar atendimento): função "Abrir chamados"
router.get('/nova', exigirFuncao('chamados'), (req, res) => telaNova(req, res, 200, null, { modo: 'pedido', enviar_voalle: true }));

router.post('/', exigirFuncao('chamados'), async (req, res) => {
  const titulo = texto(req.body.titulo);
  const descricao = texto(req.body.descricao);
  const atendimento = req.body.modo === 'atendimento' && ehEquipe(req.usuario);
  const equipes = await listarEquipesAtivas({ recebem: true }); // só as equipes que recebem chamados
  // Atendimento: numa das equipes em que quem registra atende (campo "Em qual equipe?"; sem ele, a equipe padrão)
  const equipeAtendimento = req.usuario.equipes_ids.includes(inteiro(req.body.equipe_atendimento)) ? inteiro(req.body.equipe_atendimento) : req.usuario.equipe_id;
  const equipeId = atendimento ? equipeAtendimento : inteiro(req.body.equipe_id);
  const equipe = equipes.find((e) => e.id === equipeId);
  const temCampoVoalle = req.body.voalle_campo === '1';
  const enviarVoalle = !atendimento || !temCampoVoalle || req.body.enviar_voalle === 'on';
  const valores = {
    titulo, descricao, equipe_id: equipeId, equipe_atendimento: equipeAtendimento, modo: atendimento ? 'atendimento' : 'pedido',
    solicitante_id: texto(req.body.solicitante_id), solicitante_nome: texto(req.body.solicitante_nome), solicitante_equipe_id: inteiro(req.body.solicitante_equipe_id),
    enviar_voalle: enviarVoalle,
    // Encaminhar para (só no pedido): alguém que atende na equipe escolhida já fica como responsável
    responsavel_id: atendimento ? null : inteiro(req.body.responsavel_id),
  };
  if (!equipe || !titulo || !descricao || titulo.length > 200) {
    return telaNova(req, res, 400, atendimento
      ? 'Informe o título (até 200 caracteres) e a descrição.'
      : 'Escolha a equipe e informe o título (até 200 caracteres) e a descrição.', valores);
  }

  let encaminhada = null;
  if (valores.responsavel_id) {
    encaminhada = ((await atendentesPorEquipe())[equipe.id] || []).find((p) => p.id === valores.responsavel_id);
    if (!encaminhada) return telaNova(req, res, 400, `Essa pessoa não atende na equipe ${equipe.nome}. Escolha outra ou deixe "Encaminhar para" em branco.`, valores);
  }

  // Quem pediu (só no atendimento)
  let solicitanteId = req.usuario.id;
  let externo = null;
  let solEquipe = null; // equipe de quem pediu
  let nomeSolicitante = req.usuario.nome;
  const semSolicitante = atendimento && valores.solicitante_id === 'nenhum';
  if (atendimento) {
    const { pessoas, equipesSol } = await opcoesAtendimento(req.usuario);
    solEquipe = equipesSol.find((e) => e.id === valores.solicitante_equipe_id) || null;
    if (semSolicitante) {
      nomeSolicitante = null; // define depois (a equipe, se informada, já fica guardada)
    } else if (valores.solicitante_id === 'externo') {
      externo = valores.solicitante_nome;
      if (!externo || externo.length > 120) return telaNova(req, res, 400, 'Informe o nome do solicitante (até 120 caracteres).', valores);
      nomeSolicitante = externo;
    } else {
      const p = pessoas.find((u) => String(u.id) === valores.solicitante_id);
      if (!p) return telaNova(req, res, 400, 'Escolha o solicitante (uma pessoa cadastrada ou "Outra pessoa").', valores);
      solicitanteId = p.id;
      nomeSolicitante = p.nome;
    }
    if (!solEquipe && !semSolicitante) return telaNova(req, res, 400, 'Escolha a equipe do solicitante.', valores);
  } else if (req.usuario.equipe_principal_id) {
    // Pedido: a equipe de quem abre é a principal do cadastro
    ({ rows: [solEquipe] } = await db.query('SELECT id, nome, voalle_abertura_automatica FROM equipes WHERE id = $1', [req.usuario.equipe_principal_id]));
  }
  // Equipe de quem pede sem abertura automática (Administração > Equipes): fica só no sistema e a equipe que atende
  // envia manualmente.
  const equipeSemAuto = !!solEquipe && solEquipe.voalle_abertura_automatica === false;
  // Sem solicitante não há CPF para a Voalle: fica só no sistema até alguém definir e integrar
  const soNoSistema = equipeSemAuto || (atendimento && (!enviarVoalle || semSolicitante));

  // As imagens escolhidas não voltam no formulário (o navegador não permite): o aviso pede para anexar de novo
  const erroImg = validarImagens(req);
  if (erroImg) return telaNova(req, res, 400, `${erroImg} Anexe as imagens novamente.`, valores);

  // As imagens da abertura ficam no evento "abertura" e aparecem junto da descrição
  const id = await db.transacao(async (client) => {
    const statusId = await statusInicial(client);
    const { rows } = await client.query(
      `INSERT INTO demandas (titulo, descricao, solicitante_id, status_id, equipe_id, responsavel_id, aberta_por, solicitante_externo, solicitante_equipe_id, sem_voalle, sem_solicitante)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [titulo, descricao, solicitanteId, statusId, equipe.id, atendimento ? req.usuario.id : (encaminhada ? encaminhada.id : null), req.usuario.id, externo,
        solEquipe ? solEquipe.id : null, soNoSistema, semSolicitante]
    );
    let textoAbertura = encaminhada
      ? `Demanda aberta para a equipe ${equipe.nome}, encaminhada para ${encaminhada.nome} (responsável).`
      : `Demanda aberta para a equipe ${equipe.nome}.`;
    if (semSolicitante) {
      textoAbertura = `Demanda registrada por ${req.usuario.nome}, ainda sem solicitante (será definido depois). Responsável: ${req.usuario.nome}. Fica só no sistema (não enviada à Voalle).`;
    } else if (atendimento) {
      textoAbertura = `Demanda registrada por ${req.usuario.nome} em nome de ${nomeSolicitante} (${solEquipe.nome}${externo ? ', não cadastrado no sistema' : ''}). Responsável: ${req.usuario.nome}.${enviarVoalle ? '' : ' Fica só no sistema (não enviada à Voalle).'}`;
    }
    await registrarComImagens(req, client, {
      demandaId: rows[0].id, tipo: 'abertura', texto: textoAbertura, dados: encaminhada ? { encaminhadaPara: encaminhada.id } : null,
    });
    if (equipeSemAuto) {
      await registrarEvento(client, {
        demandaId: rows[0].id, autorId: req.usuario.id, tipo: 'voalle_sync', interno: true,
        texto: `A equipe do solicitante (${solEquipe.nome}) está sem abertura automática na Voalle (Administração > Equipes): a demanda fica só no sistema. Para levar à Voalle, use "Enviar para a Voalle" ou "Vincular à Voalle" ao concluir.`,
      });
    }
    return rows[0].id;
  });
  email.novaDemanda(await buscarDemanda(id), (req.files || []).length).catch(console.error);
  let msgAbertura = atendimento
    ? `Demanda #${id} registrada${semSolicitante ? ' sem solicitante' : ` em nome de ${nomeSolicitante}`}, com você como responsável${qtdImagensMsg(req)}.`
    : `Chamado #${id} aberto para ${equipe.nome}${encaminhada ? `, encaminhado para ${encaminhada.nome}` : ''}${qtdImagensMsg(req)}. A equipe foi avisada por e-mail.`;
  if (semSolicitante) {
    msgAbertura += ' Defina o solicitante quando quiser em Dados > Definir solicitante. Ela fica só no sistema até lá.';
  } else if (equipeSemAuto) {
    // Quem pede (solicitante) não precisa saber da Voalle; o atendente é avisado de que o envio é manual
    if (atendimento) msgAbertura += ` Ela fica só no sistema: a equipe ${solEquipe.nome} está sem abertura automática na Voalle. Envie pelo botão "Enviar para a Voalle" quando quiser.`;
  } else if (soNoSistema) {
    msgAbertura += ' Ela fica só no sistema; ao concluir, o sistema pergunta se deseja integrar à Voalle.';
  } else {
    const auto = await voalleFluxo.abrirAutomatico(id, req.usuario.id);
    if (auto && auto.ok) {
      msgAbertura += ` Registrada na Voalle com o protocolo ${auto.protocolo}.`;
      email.voalleCriada(await buscarDemanda(id)).catch(console.error);
    } else if (auto) {
      msgAbertura += atendimento ? ` Não foi possível registrar na Voalle agora: ${auto.msg}` : ' Não foi possível registrar na Voalle agora; a equipe vai fazer isso.';
    }
  }
  req.session.flash = { tipo: 'ok', msg: msgAbertura };
  res.redirect(`/demandas/${id}`);
});

// Fica antes de "/:id".
// Todas as demandas e Supervisão ficam em Demandas da equipe (/painel) e Dashboards (/painel/dashboards), com o filtro
// Equipe dentro da tela. Endereços antigos levam para lá (com os filtros do endereço).
const consulta = (req) => (req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '');
router.get(['/todas', '/supervisao'], (req, res) => res.redirect('/painel' + consulta(req)));
router.get(['/todas/dashboards', '/supervisao/dashboards'], (req, res) => res.redirect('/painel/dashboards' + consulta(req)));

router.get('/minhas', exigirFuncao('chamados'), async (req, res) => {
  const status = texto(req.query.status) || 'todas';
  const opcoesLista = { solicitanteId: req.usuario.id, status, q: texto(req.query.q) };
  // Paginação: 5 por página (ou 10/20/25/50/100, escolha guardada por pessoa)
  const [porPagina, total] = await Promise.all([preferencias.porPagina(req.usuario.id, 'minhas', req.query.por_pagina), contarDemandas(opcoesLista)]);
  const pag = paginacao(total, porPagina, req.query.pagina);
  const demandas = await listarDemandas({ ...opcoesLista, limite: porPagina, offset: pag.offset });
  res.render('minhas', { titulo: 'Meus chamados', demandas, pag, opcoesPorPagina: preferencias.POR_PAGINA, filtros: { status, q: texto(req.query.q) } });
});

// ---------- Detalhe ----------

router.get('/:id', async (req, res) => {
  const demanda = await carregar(req, res);
  if (!demanda) return;
  const atende = podeAtender(req.usuario, demanda);
  // Acompanha: vê pela função "Ver todas as demandas" ou como supervisor, sem ser da equipe nem o solicitante
  const acompanha = !atende && demanda.solicitante_id !== req.usuario.id && podeAcompanhar(req.usuario, demanda);
  const internos = veInternos(req.usuario, demanda);
  // Quem acompanha com "Editar dados das demandas": editar, alterar solicitante e excluir (menu ⋯ dos dados)
  const edita = editaDados(req.usuario, demanda);
  const eventos = await listarEventos(demanda.id, { incluirInternos: internos });
  const [equipe, tipos, categorias, { pessoas, equipesSol }] = atende
    ? await Promise.all([listarEquipe(demanda.equipe_id), listarTiposAndamento(), arvoreCategorias(demanda.equipe_id), opcoesAtendimento(req.usuario)])
    : [[], [], [], edita ? await opcoesAtendimento(req.usuario, { forcar: true }) : { pessoas: [], equipesSol: [] }];
  // Transferência: equipes que recebem chamados e quem atende em cada uma
  const transfere = !demanda.encerrada && podeTransferir(req.usuario, demanda);
  const [equipesTransf, atendentes] = transfere ? await Promise.all([listarEquipesAtivas({ recebem: true }), atendentesPorEquipe()]) : [[], {}];
  // Lembretes (só os da própria pessoa): com a demanda aberta, para a equipe e quem acompanha
  const lembra = !demanda.encerrada && lembretes.podeLembrar(req.usuario, demanda);
  res.render('demanda', {
    // Checklist: quem vê os apontamentos vê; só quem atende altera, com a demanda aberta
    checklist: internos ? await checklist.listar(demanda.id) : [], mudaChecklist: atende && !demanda.encerrada, limiteItem: checklist.LIMITES.item,
    lembra, lembretes: lembra ? await lembretes.listar(req.usuario.id, demanda.id) : [], unidadesLembrete: lembretes.UNIDADES,
    transfere, equipesTransf, atendentes,
    titulo: `${atende || acompanha ? 'Demanda' : 'Chamado'} #${demanda.id}`, demanda, eventos, equipe, tipos, categorias, atende, acompanha, edita, internos, pessoas, equipesSol, telaCheia: true,
    faltaEnvio: voalleFluxo.faltaParaEnviar(demanda),
    cancelaVoalle: !!voalle.padroes().statusCancelamentoId, // excluir cancela a solicitação aberta na Voalle
  });
});

// Comentário: visível para os dois lados e avisa a outra parte
router.post('/:id/comentarios', async (req, res) => {
  const demanda = await carregar(req, res);
  if (!demanda) return;
  const msg = texto(req.body.texto);
  const erroImg = validarImagens(req);
  if (erroImg) return voltarComMensagem(req, res, demanda.id, 'erro', erroImg);
  if (!msg && !(req.files || []).length) return voltarComMensagem(req, res, demanda.id, 'erro', 'Escreva o comentário ou anexe uma imagem.');
  await db.transacao((client) => registrarComImagens(req, client, { demandaId: demanda.id, tipo: 'comentario', texto: msg || null }));
  const papel = podeAtender(req.usuario, demanda) ? 'equipe' : demanda.solicitante_id === req.usuario.id ? 'solicitante' : 'acompanhamento';
  email.comentario(demanda, req.usuario, (msg || '') + qtdImagensMsg(req), papel).catch(console.error);
  const sync = await voalleFluxo.aposComentario(demanda, req.usuario.id, msg, (req.files || []).length);
  voltarComMensagem(req, res, demanda.id, sync && !sync.ok ? 'erro' : 'ok', comVoalle('Comentário registrado' + qtdImagensMsg(req) + '.', sync));
});

// ---------- Lembretes (pessoais: sem evento no histórico e sem Voalle) ----------

async function carregarParaLembrar(req, res) {
  const demanda = await carregar(req, res);
  if (!demanda) return null;
  if (!lembretes.podeLembrar(req.usuario, demanda)) { negar(res); return null; }
  return demanda;
}

router.post('/:id/lembretes', async (req, res) => {
  const demanda = await carregarParaLembrar(req, res);
  if (!demanda) return;
  if (demanda.encerrada) return voltarComMensagem(req, res, demanda.id, 'erro', 'Lembretes são só para demandas abertas.');
  const { erro, lembrete } = await lembretes.criar(req.usuario.id, demanda.id, req.body);
  if (erro) return voltarComMensagem(req, res, demanda.id, 'erro', erro);
  voltarComMensagem(req, res, demanda.id, 'ok', `Lembrete criado. Aparece em ${fmtDataHora(lembrete.proximo_em)}.`);
});

router.post('/:id/lembretes/:lembrete/alternar', async (req, res) => {
  const demanda = await carregarParaLembrar(req, res);
  if (!demanda) return;
  const l = await lembretes.alternar(req.usuario.id, demanda.id, inteiro(req.params.lembrete));
  if (!l) return voltarComMensagem(req, res, demanda.id, 'erro', 'Lembrete não encontrado.');
  voltarComMensagem(req, res, demanda.id, 'ok', l.ativo ? `Lembrete ativado. Aparece em ${fmtDataHora(l.proximo_em)}.` : 'Lembrete desativado.');
});

router.post('/:id/lembretes/:lembrete/excluir', async (req, res) => {
  const demanda = await carregarParaLembrar(req, res);
  if (!demanda) return;
  const ok = await lembretes.excluir(req.usuario.id, demanda.id, inteiro(req.params.lembrete));
  voltarComMensagem(req, res, demanda.id, ok ? 'ok' : 'erro', ok ? 'Lembrete excluído.' : 'Lembrete não encontrado.');
});

// ---------- Ações da equipe destino ----------

// Checklist (JSON; CSRF no cabeçalho): criar { texto }, marcar { item, feito }, editar { item, texto }, excluir { item }
router.post('/:id/checklist/:acao', async (req, res) => {
  const demanda = await carregar(req, res, { atender: true });
  if (!demanda) return;
  const r = await checklist.executar(demanda, req.usuario, req.params.acao, req.body || {});
  if (r.erro) return res.status(r.status).json({ erro: r.erro });
  res.json({ itens: r.itens });
});

// Apontamento interno: a equipe da demanda, ou quem acompanha com a função "Ver e registrar apontamentos internos"
router.post('/:id/apontamentos', async (req, res) => {
  const demanda = await carregar(req, res);
  if (!demanda) return;
  if (!veInternos(req.usuario, demanda)) return negar(res);
  const msg = texto(req.body.texto);
  const erroImg = validarImagens(req);
  if (erroImg) return voltarComMensagem(req, res, demanda.id, 'erro', erroImg);
  if (!msg && !(req.files || []).length) return voltarComMensagem(req, res, demanda.id, 'erro', 'Escreva o apontamento ou anexe uma imagem.');
  await db.transacao((client) => registrarComImagens(req, client, { demandaId: demanda.id, tipo: 'apontamento', texto: msg || null, interno: true }));
  const sync = await voalleFluxo.aposApontamento(demanda, req.usuario.id, msg, (req.files || []).length);
  voltarComMensagem(req, res, demanda.id, sync && !sync.ok ? 'erro' : 'ok', comVoalle('Apontamento interno registrado' + qtdImagensMsg(req) + '.', sync));
});

router.post('/:id/triagem', async (req, res) => {
  const demanda = await carregar(req, res, { atender: true });
  if (!demanda) return;

  const responsavelId = inteiro(req.body.responsavel_id);
  const categoriaId = inteiro(req.body.categoria_id);
  const subcategoriaId = inteiro(req.body.subcategoria_id);
  const itemId = inteiro(req.body.item_id);
  const peso = inteiro(req.body.peso);
  const prazo = texto(req.body.prazo);
  const precisaVoalle = req.body.precisa_voalle === 'on';

  const equipe = await listarEquipe(demanda.equipe_id);
  const responsavel = responsavelId ? equipe.find((u) => u.id === responsavelId) : null;
  const categorias = await arvoreCategorias(demanda.equipe_id);
  const categoria = categorias.find((c) => c.id === categoriaId);
  const subcategoria = categoria && subcategoriaId ? categoria.subcategorias.find((s) => s.id === subcategoriaId) : null;
  const item = subcategoria && itemId ? subcategoria.itens.find((i) => i.id === itemId) : null;

  let erro = null;
  if (responsavelId && !responsavel) erro = 'Responsável inválido (precisa ser da equipe desta demanda).';
  else if (!categoria) erro = 'Escolha a categoria.';
  else if (subcategoriaId && !subcategoria) erro = 'A subcategoria não pertence à categoria escolhida.';
  else if (itemId && !item) erro = 'O item não pertence à subcategoria escolhida.';
  else if (!peso || peso < 1 || peso > 5) erro = 'O peso deve ser de 1 a 5.';
  else if (!DATA_RE.test(prazo)) erro = 'Informe o prazo.';
  if (erro) return voltarComMensagem(req, res, demanda.id, 'erro', erro);

  let statusIntegracao = demanda.voalle_status_integracao;
  if (precisaVoalle && !demanda.voalle_protocolo && statusIntegracao !== 'falha') statusIntegracao = 'pendente';
  if (!precisaVoalle && statusIntegracao === 'pendente') statusIntegracao = null;

  const cat = [categoria, subcategoria, item].filter(Boolean).map((c) => c.nome).join(' › ');
  await db.transacao(async (client) => {
    await client.query(
      `UPDATE demandas SET responsavel_id = $1, categoria_id = $2, subcategoria_id = $3, item_id = $4, peso = $5, prazo = $6,
              precisa_voalle = $7, voalle_status_integracao = $8, triada_em = COALESCE(triada_em, now())
        WHERE id = $9`,
      [responsavelId, categoriaId, subcategoria ? subcategoria.id : null, item ? item.id : null, peso, prazo, precisaVoalle, statusIntegracao, demanda.id]
    );
    await registrarEvento(client, {
      demandaId: demanda.id,
      autorId: req.usuario.id,
      tipo: 'triagem',
      texto: `Responsável: ${responsavel ? responsavel.nome : 'Sem atendente'} · Categoria: ${cat} · Prazo: ${fmtData(prazo)}`,
      dados: { responsavelId, responsavelAnteriorId: demanda.responsavel_id, categoriaId, subcategoriaId: subcategoria ? subcategoria.id : null, itemId: item ? item.id : null, peso, prazo, prazoAnterior: demanda.prazo, precisaVoalle },
    });
  });
  const atualizada = await buscarDemanda(demanda.id);
  email.triagem(atualizada).catch(console.error);

  let msg = 'Triagem salva. O solicitante foi avisado por e-mail.';
  if (demanda.voalle_protocolo && demanda.prazo && demanda.prazo !== prazo) {
    msg += ' Na Voalle, o prazo segue o SLA da matriz da categoria; a data digitada vai no relato.';
  }
  const syncResp = responsavelId && responsavelId !== demanda.responsavel_id
    ? await voalleFluxo.aposMudarResponsavel(atualizada, req.usuario.id)
    : null;
  const syncRelato = await voalleFluxo.aposTriagem(atualizada, req.usuario.id, {
    responsavel: responsavel ? responsavel.nome : null, categoria, subcategoria, item, peso, prazo: fmtData(prazo),
  });
  // "Precisa ir para a Voalle" marcado e ainda sem protocolo: envia agora, com os dados desta triagem
  let syncEnvio = null;
  if (precisaVoalle && !atualizada.voalle_protocolo && voalle.estaConfigurada()) {
    syncEnvio = await voalleFluxo.enviarPelaTriagem(demanda.id, req.usuario.id);
  }
  const syncs = [syncResp, syncRelato, syncEnvio].filter(Boolean);
  const falha = syncs.find((s) => !s.ok);
  // Erro da triagem na Voalle (relato ou envio): guarda o motivo, ou limpa se deu certo. Ao concluir, a tela avisa.
  const falhaTriagem = [syncRelato, syncEnvio].find((s) => s && !s.ok);
  await db.query('UPDATE demandas SET triagem_voalle_erro = $1 WHERE id = $2', [falhaTriagem ? falhaTriagem.msg : null, demanda.id]);
  const confirmacoes = syncs.filter((s) => s.ok && s.msg).map((s) => s.msg).join(' ');
  voltarComMensagem(req, res, demanda.id, falha ? 'erro' : 'ok', comVoalle(msg, falha || (confirmacoes ? { ok: true, msg: confirmacoes } : null)));
});

// Editar título e descrição: só quem tem a função (perfil de acesso), da equipe, e só enquanto a demanda não foi para a Voalle
router.post('/:id/editar', async (req, res) => {
  const demanda = await carregar(req, res);
  if (!demanda) return;
  const erro = (msg) => voltarComMensagem(req, res, demanda.id, 'erro', msg);
  // A equipe (com "Editar título e descrição") ou quem acompanha com "Editar dados das demandas"
  const pode = (podeAtender(req.usuario, demanda) && temFuncao(req.usuario, 'demandas.editar')) || editaDados(req.usuario, demanda);
  if (!pode) return erro('O seu perfil de acesso não permite editar o título e a descrição.');
  if (demanda.voalle_protocolo) {
    return erro(`A demanda já foi enviada à Voalle (protocolo ${demanda.voalle_protocolo}): o título e a descrição não podem mais ser editados.`);
  }
  const titulo = texto(req.body.titulo);
  const descricao = texto(req.body.descricao);
  if (!titulo || !descricao || titulo.length > 200) return erro('Informe o título (até 200 caracteres) e a descrição.');
  if (titulo === demanda.titulo && descricao === demanda.descricao) return erro('Nada foi alterado.');
  const partes = [];
  if (titulo !== demanda.titulo) partes.push(`Título anterior: ${demanda.titulo}`);
  if (descricao !== demanda.descricao) partes.push('Descrição alterada.');
  await db.transacao(async (client) => {
    await client.query('UPDATE demandas SET titulo = $1, descricao = $2 WHERE id = $3', [titulo, descricao, demanda.id]);
    await registrarEvento(client, {
      demandaId: demanda.id, autorId: req.usuario.id, tipo: 'edicao', texto: partes.join('\n'),
      dados: { tituloAnterior: demanda.titulo, descricaoAnterior: demanda.descricao },
    });
  });
  voalleFluxo.aposEdicao(await buscarDemanda(demanda.id), req.usuario.id);
  voltarComMensagem(req, res, demanda.id, 'ok', 'Título e descrição atualizados.');
});

// Definir/alterar o solicitante (equipe da demanda ou quem acompanha com "Editar dados das demandas"). Fica no histórico (com o motivo, opcional) e vira relato na Voalle.
router.post('/:id/solicitante', async (req, res) => {
  const demanda = await carregar(req, res);
  if (!demanda) return;
  // A equipe ou quem acompanha com "Editar dados das demandas"
  const acompEdita = !podeAtender(req.usuario, demanda) && editaDados(req.usuario, demanda);
  if (!podeAtender(req.usuario, demanda) && !acompEdita) return negar(res);
  const { pessoas, equipesSol } = await opcoesAtendimento(req.usuario, { forcar: acompEdita });
  const escolha = texto(req.body.solicitante_id);
  const motivo = texto(req.body.motivo);
  const solEquipe = equipesSol.find((e) => e.id === inteiro(req.body.solicitante_equipe_id));
  const erro = (msg) => voltarComMensagem(req, res, demanda.id, 'erro', msg);
  if (motivo && motivo.length > 1000) return erro('O motivo pode ter até 1000 caracteres.');

  let novoId;
  let externo = null;
  let nome;
  if (escolha === 'externo') {
    externo = texto(req.body.solicitante_nome);
    if (!externo || externo.length > 120) return erro('Informe o nome do solicitante (até 120 caracteres).');
    novoId = req.usuario.id; // pessoa de fora: fica vinculada (e na Voalle, no CPF) de quem fez a alteração
    nome = externo;
  } else {
    const p = pessoas.find((u) => String(u.id) === escolha);
    if (!p) return erro('Escolha o solicitante (uma pessoa cadastrada ou "Outra pessoa").');
    novoId = p.id;
    nome = p.nome;
  }
  if (!solEquipe) return erro('Escolha a equipe do solicitante.');

  const mesmo = !demanda.sem_solicitante && demanda.solicitante_id === novoId
    && (demanda.solicitante_externo || null) === externo && demanda.solicitante_equipe_id === solEquipe.id;
  if (mesmo) return erro('Nada foi alterado: o solicitante e a equipe dele já são esses.');

  const de = demanda.sem_solicitante ? null
    : `${demanda.solicitante_nome}${demanda.solicitante_equipe ? ' – ' + demanda.solicitante_equipe : ''}${demanda.solicitante_externo ? ' (não cadastrado)' : ''}`;
  const para = `${nome} – ${solEquipe.nome}${externo ? ' (não cadastrado)' : ''}`;
  const resumoTroca = de ? `Solicitante alterado de ${de} para ${para}.` : `Solicitante definido: ${para}.`;
  const textoEvento = resumoTroca + (motivo ? `\nMotivo: ${motivo}` : '');

  await db.transacao(async (client) => {
    await client.query(
      `UPDATE demandas SET solicitante_id = $1, solicitante_externo = $2, solicitante_equipe_id = $3, sem_solicitante = FALSE,
              aberta_por = COALESCE(aberta_por, solicitante_id) WHERE id = $4`,
      [novoId, externo, solEquipe.id, demanda.id]
    );
    await registrarEvento(client, {
      demandaId: demanda.id, autorId: req.usuario.id, tipo: 'solicitante', texto: textoEvento,
      dados: {
        deId: demanda.sem_solicitante ? null : demanda.solicitante_id, deNome: de,
        paraId: externo ? null : novoId, paraNome: para, equipeId: solEquipe.id, motivo: motivo || null,
      },
    });
  });
  const sync = await voalleFluxo.aposMudarSolicitante(await buscarDemanda(demanda.id), req.usuario.id, textoEvento);
  let aviso = resumoTroca;
  if (demanda.voalle_protocolo) aviso += ' A troca foi registrada como relato na Voalle (a Voalle não permite trocar o solicitante de uma solicitação já aberta).';
  else if (demanda.sem_voalle) aviso += ' A demanda continua só no sistema; ao concluir, o sistema pergunta se deseja integrar.';
  voltarComMensagem(req, res, demanda.id, sync && !sync.ok ? 'erro' : 'ok', comVoalle(aviso, sync));
});

router.post('/:id/assumir', async (req, res) => {
  const demanda = await carregar(req, res, { atender: true });
  if (!demanda) return;
  if (demanda.responsavel_id === req.usuario.id) {
    return voltarComMensagem(req, res, demanda.id, 'erro', 'Você já é o responsável por esta demanda.');
  }
  await db.transacao(async (client) => {
    await client.query('UPDATE demandas SET responsavel_id = $1 WHERE id = $2', [req.usuario.id, demanda.id]);
    await registrarEvento(client, {
      demandaId: demanda.id, autorId: req.usuario.id, tipo: 'assumir',
      texto: `${req.usuario.nome} assumiu a demanda.`,
      dados: { anteriorId: demanda.responsavel_id },
    });
  });
  const sync = await voalleFluxo.aposMudarResponsavel(await buscarDemanda(demanda.id), req.usuario.id);
  voltarComMensagem(req, res, demanda.id, sync && !sync.ok ? 'erro' : 'ok', comVoalle('Você assumiu a demanda.', sync));
});

// Transferência (opção "Transferência" do Novo andamento): leva a demanda para outra equipe que recebe chamados e/ou
// para uma pessoa que atende nela. Pode quem atende a demanda e os supervisores da equipe que a recebeu.
// Categoria de outra equipe é limpa (a equipe nova refaz a triagem). Vira relato na Voalle.
async function transferir(req, res) {
  const demanda = await carregar(req, res);
  if (!demanda) return;
  if (!podeTransferir(req.usuario, demanda)) return negar(res);
  if (demanda.encerrada) {
    return voltarComMensagem(req, res, demanda.id, 'erro', 'A demanda está encerrada. Reabra antes de transferir.');
  }
  const [equipes, atendentes] = await Promise.all([listarEquipesAtivas({ recebem: true }), atendentesPorEquipe()]);
  const destino = equipes.find((e) => e.id === inteiro(req.body.equipe_destino));
  if (!destino) return voltarComMensagem(req, res, demanda.id, 'erro', 'Escolha a equipe que vai receber a demanda.');
  let pessoa = null;
  if (texto(req.body.responsavel_destino)) {
    pessoa = (atendentes[destino.id] || []).find((p) => p.id === inteiro(req.body.responsavel_destino));
    if (!pessoa) return voltarComMensagem(req, res, demanda.id, 'erro', `Esta pessoa não atende na equipe ${destino.nome}.`);
  }
  const mesmaEquipe = destino.id === demanda.equipe_id;
  if (mesmaEquipe && (!pessoa || pessoa.id === demanda.responsavel_id)) {
    return voltarComMensagem(req, res, demanda.id, 'erro', 'A demanda já está nesta equipe: escolha outra equipe ou outra pessoa.');
  }
  const msg = texto(req.body.texto);
  if (!msg) return voltarComMensagem(req, res, demanda.id, 'erro', 'Informe o motivo da transferência.');
  const erroImg = validarImagens(req);
  if (erroImg) return voltarComMensagem(req, res, demanda.id, 'erro', erroImg);

  // Mudou de equipe: categoria cadastrada só para a equipe antiga não vale na nova (refaz a triagem)
  let triagemLimpa = false;
  if (!mesmaEquipe && demanda.categoria_id) {
    const { rows: [c] } = await db.query('SELECT equipe_id FROM categorias WHERE id = $1', [demanda.categoria_id]);
    triagemLimpa = !!(c && c.equipe_id && c.equipe_id !== destino.id);
  }
  const novoResp = pessoa ? pessoa.id : mesmaEquipe ? demanda.responsavel_id : null;
  const responsavelMudou = novoResp !== demanda.responsavel_id;
  const partes = [mesmaEquipe ? `Transferida para ${pessoa.nome}` : `Transferida de ${demanda.equipe_nome || 'outra equipe'} para ${destino.nome}`];
  if (!mesmaEquipe) partes.push(pessoa ? `Responsável: ${pessoa.nome}` : 'Sem responsável (a equipe define)');
  if (triagemLimpa) partes.push('Categoria removida: a equipe nova refaz a triagem');
  const corpo = partes.join(' · ') + `\n${msg}`;
  await db.transacao(async (client) => {
    await client.query(
      `UPDATE demandas SET equipe_id = $1, responsavel_id = $2, kanban_posicao = NULL, kanban_grupos = NULL,
              categoria_id = CASE WHEN $3 THEN NULL ELSE categoria_id END,
              subcategoria_id = CASE WHEN $3 THEN NULL ELSE subcategoria_id END,
              item_id = CASE WHEN $3 THEN NULL ELSE item_id END,
              triada_em = CASE WHEN $3 THEN NULL ELSE triada_em END
        WHERE id = $4`,
      [destino.id, novoResp, triagemLimpa, demanda.id]
    );
    await registrarComImagens(req, client, {
      demandaId: demanda.id, tipo: 'transferencia', texto: corpo,
      dados: {
        equipeAnteriorId: demanda.equipe_id, equipeAnteriorNome: demanda.equipe_nome, equipeId: destino.id, equipeNome: destino.nome,
        responsavelAnteriorId: demanda.responsavel_id, responsavelId: pessoa ? pessoa.id : null, responsavelNome: pessoa ? pessoa.nome : null,
        mensagem: msg, triagemLimpa,
      },
    });
  });
  const atualizada = await buscarDemanda(demanda.id);
  const sync = await voalleFluxo.aposTransferencia(atualizada, req.usuario.id, corpo, {
    responsavelMudou: responsavelMudou && !!novoResp, qtdImagens: (req.files || []).length,
  });
  const para = pessoa ? (mesmaEquipe ? pessoa.nome : `${pessoa.nome} (${destino.nome})`) : destino.nome;
  const aviso = comVoalle(`Demanda transferida para ${para}.`, sync);
  const tipoMsg = sync && !sync.ok ? 'erro' : 'ok';
  // Quem transferiu pode deixar de ver a demanda (saiu das equipes dele): volta para a lista
  if (podeAtender(req.usuario, atualizada) || podeAcompanhar(req.usuario, atualizada) || atualizada.solicitante_id === req.usuario.id) {
    return voltarComMensagem(req, res, demanda.id, tipoMsg, aviso);
  }
  req.session.flash = { tipo: tipoMsg, msg: `${aviso} Ela saiu das suas equipes.` };
  res.redirect('/painel');
}

router.post('/:id/transferir', transferir);

router.post('/:id/andamento', async (req, res) => {
  if (req.body.status_id === 'transferencia') return transferir(req, res);
  const demanda = await carregar(req, res, { atender: true });
  if (!demanda) return;
  if (demanda.encerrada) {
    return voltarComMensagem(req, res, demanda.id, 'erro', 'A demanda está encerrada. Reabra antes de dar andamento.');
  }
  const tipos = await listarTiposAndamento();
  const tipo = tipos.find((t) => t.id === inteiro(req.body.status_id));
  const msg = texto(req.body.texto);
  const novoPrazo = texto(req.body.prazo);
  if (!tipo) return voltarComMensagem(req, res, demanda.id, 'erro', 'Escolha o tipo de andamento.');
  if (tipo.encerra && !triagemFeita(demanda)) {
    return voltarComMensagem(req, res, demanda.id, 'erro', 'Faça a triagem antes de concluir: a demanda precisa de categoria e prazo.');
  }
  // Triagem salva aqui, mas não concluída na Voalle: só encerra com a confirmação do aviso
  if (tipo.encerra && demanda.triagem_voalle_erro && req.body.confirmar_triagem_voalle !== '1') {
    return voltarComMensagem(req, res, demanda.id, 'erro', `A triagem não foi concluída na Voalle: ${demanda.triagem_voalle_erro}. Para encerrar mesmo assim, confirme o aviso.`);
  }
  if (novoPrazo && !DATA_RE.test(novoPrazo)) return voltarComMensagem(req, res, demanda.id, 'erro', 'Prazo inválido.');
  const erroImg = validarImagens(req);
  if (erroImg) return voltarComMensagem(req, res, demanda.id, 'erro', erroImg);
  if ((tipo.encerra || /suporte/i.test(tipo.nome)) && !msg) {
    return voltarComMensagem(req, res, demanda.id, 'erro',
      tipo.encerra ? 'Descreva a solução para concluir (ela vai para o solicitante e para a Voalle).' : 'Descreva o encaminhamento ao suporte de terceiros.');
  }

  // Demanda sem protocolo na Voalle: ao concluir, a tela pergunta se deseja integrar (integrar_voalle=1).
  // Abre a solicitação ANTES de concluir, para a conclusão virar relato e encerrar a solicitação lá.
  let msgIntegracao = '';
  if (tipo.encerra && !demanda.voalle_protocolo && req.body.integrar_voalle === '1') {
    const ab = await voalleFluxo.abrirAutomatico(demanda.id, req.usuario.id, { forcar: true });
    if (ab && ab.ok) msgIntegracao = ` Integrada à Voalle com o protocolo ${ab.protocolo}.`;
    else if (ab) msgIntegracao = ` ⚠️ Não foi possível integrar à Voalle: ${ab.msg}`;
    else msgIntegracao = ' ⚠️ A integração com a Voalle não está configurada.';
  }

  const prazoMudou = novoPrazo && novoPrazo !== demanda.prazo;
  await db.transacao(async (client) => {
    await client.query(
      `UPDATE demandas SET status_id = $1, encerrada = $2, prazo = COALESCE($3, prazo),
              concluida_em = CASE WHEN $2 THEN now() ELSE concluida_em END,
              kanban_grupos = CASE WHEN status_id = $1 THEN kanban_grupos END,
              kanban_posicao = CASE WHEN status_id = $1 THEN kanban_posicao END -- mudou de status: vai para o fim da coluna
        WHERE id = $4`,
      [tipo.id, tipo.encerra, novoPrazo || null, demanda.id]
    );
    const partes = [`Status: ${tipo.nome}`];
    if (prazoMudou) partes.push(`Prazo alterado para ${fmtData(novoPrazo)}`);
    await registrarComImagens(req, client, {
      demandaId: demanda.id, tipo: 'andamento',
      texto: partes.join(' · ') + (msg ? `\n${msg}` : ''),
      dados: {
        statusId: tipo.id, statusNome: tipo.nome, statusAnteriorId: demanda.status_id,
        prazo: prazoMudou ? novoPrazo : undefined, prazoAnterior: prazoMudou ? demanda.prazo : undefined, mensagem: msg,
      },
    });
  });
  const atualizada = await buscarDemanda(demanda.id);
  email.andamento(atualizada, msg).catch(console.error);

  let aviso = (tipo.encerra ? 'Demanda concluída e encerrada.' : 'Andamento registrado.') + msgIntegracao;
  if (/suporte/i.test(tipo.nome) && !demanda.voalle_protocolo && res.locals.voalleAtiva) {
    aviso += ' Se for preciso, envie a solicitação para a Voalle.';
  }
  const sync = await voalleFluxo.aposAndamento(atualizada, req.usuario.id, tipo, msg, {
    prazoNovo: prazoMudou ? fmtData(novoPrazo) : null, qtdImagens: (req.files || []).length,
  });
  voltarComMensagem(req, res, demanda.id, sync && !sync.ok ? 'erro' : 'ok', comVoalle(aviso, sync));
});

router.post('/:id/reabrir', async (req, res) => {
  const demanda = await carregar(req, res, { atender: true });
  if (!demanda) return;
  if (!demanda.encerrada) return voltarComMensagem(req, res, demanda.id, 'erro', 'A demanda não está encerrada.');
  const tipos = await listarTiposAndamento();
  const tipo = tipos.find((t) => t.id === inteiro(req.body.status_id) && !t.encerra);
  const motivo = texto(req.body.texto);
  if (!tipo) return voltarComMensagem(req, res, demanda.id, 'erro', 'Escolha o novo status.');
  if (!motivo) return voltarComMensagem(req, res, demanda.id, 'erro', 'Informe o motivo da reabertura.');

  await db.transacao(async (client) => {
    await client.query(
      'UPDATE demandas SET encerrada = FALSE, concluida_em = NULL, status_id = $1, kanban_posicao = NULL, kanban_grupos = NULL WHERE id = $2',
      [tipo.id, demanda.id]
    );
    await registrarEvento(client, {
      demandaId: demanda.id, autorId: req.usuario.id, tipo: 'reabertura',
      texto: `Status: ${tipo.nome}\n${motivo}`, dados: { statusId: tipo.id },
    });
  });
  email.andamento(await buscarDemanda(demanda.id), `Demanda reaberta: ${motivo}`).catch(console.error);
  const sync = await voalleFluxo.aposReabertura(demanda, req.usuario.id, tipo.nome, motivo);
  voltarComMensagem(req, res, demanda.id, sync && !sync.ok ? 'erro' : 'ok', comVoalle('Demanda reaberta.', sync));
});

// Exclusão: a própria equipe com a função Excluir demandas, ou quem acompanha a demanda com "Editar dados das demandas".
// Move para a lixeira; dá para restaurar ou apagar de vez em Painel > Excluídas (services/lixeira.js).
router.post('/:id/excluir', async (req, res) => {
  const demanda = await carregar(req, res);
  if (!demanda) return;
  const daEquipe = podeAtender(req.usuario, demanda) && temFuncao(req.usuario, 'demandas.excluir');
  if (!daEquipe && !editaDados(req.usuario, demanda)) return negar(res);

  const motivo = texto(req.body.motivo);
  if (!motivo) return voltarComMensagem(req, res, demanda.id, 'erro', 'Informe o motivo da exclusão.');
  if (texto(req.body.confirmacao).replace(/^#/, '') !== String(demanda.id)) {
    return voltarComMensagem(req, res, demanda.id, 'erro', `Para confirmar, digite o número da demanda (${demanda.id}).`);
  }

  const sync = await voalleFluxo.aposExclusao(demanda, req.usuario.id, motivo);
  await moverParaLixeira(demanda, req.usuario, motivo);
  email.demandaExcluida(demanda, req.usuario, motivo).catch(console.error);

  let msg = daEquipe
    ? `Demanda #${demanda.id} movida para a lixeira. Para restaurar ou apagar de vez, use Painel > Excluídas.`
    : `Demanda #${demanda.id} movida para a lixeira. A equipe ${demanda.equipe_nome || 'que atende'} pode restaurar em Demandas > Excluídas.`;
  if (sync && sync.cancelada) msg += ` A solicitação ${demanda.voalle_protocolo} foi cancelada na Voalle.`;
  else if (sync && sync.ok) msg += ` A exclusão foi registrada na solicitação ${demanda.voalle_protocolo} da Voalle, mas o status não mudou: configure VOALLE_STATUS_CANCELAMENTO para cancelar automaticamente.`;
  else if (sync) msg += ` ⚠️ Não foi possível cancelar a solicitação ${demanda.voalle_protocolo} na Voalle (${sync.msg}): cancele por lá.`;
  else if (demanda.voalle_protocolo && demanda.voalle_encerrada_em) msg += ` A solicitação ${demanda.voalle_protocolo} já estava encerrada na Voalle.`;
  req.session.flash = { tipo: sync && !sync.ok ? 'erro' : 'ok', msg };
  res.redirect('/painel');
});

module.exports = router;
