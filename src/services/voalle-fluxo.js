// Regras de negócio da integração com a Voalle:
// - solicitante e responsável identificados pelo CPF do cadastro de usuários;
// - descrição montada automaticamente (demanda + suporte de terceiros + solução);
// - responsável na Voalle = último atendente que assumiu a demanda;
// - abertura automática na Voalle (por equipe) e relatos automáticos de tudo o que acontece depois.
const db = require('../db');
const voalle = require('./voalle');
const { registrarEvento } = require('./eventos');
const { buscarDemanda } = require('./demandas');
const { fmtData, fmtDataHora, fmtCpf, triagemFeita } = require('../helpers');

const { VoalleErro } = voalle;

// ID da pessoa na Voalle a partir do CPF do usuário (guardado em usuarios.voalle_pessoa_id)
async function pessoaIdDoUsuario({ id, nome, cpf, voallePessoaId }, papel, ctx) {
  if (voallePessoaId) return voallePessoaId;
  if (!cpf) throw new VoalleErro(`${nome} (${papel}) não tem CPF no cadastro. Peça ao administrador para cadastrar em Cadastros > Usuários.`);
  const pessoa = await voalle.buscarPessoaPorDocumento(cpf, ctx);
  if (!pessoa) throw new VoalleErro(`O CPF ${fmtCpf(cpf)} de ${nome} (${papel}) não foi encontrado na Voalle.`);
  await db.query('UPDATE usuarios SET voalle_pessoa_id = $1 WHERE id = $2', [pessoa.id, id]);
  return pessoa.id;
}

function solicitanteDe(d) {
  // Solicitante de fora do sistema: na Voalle a solicitação fica no nome (CPF) de quem registrou; o nome de fora vai na descrição
  const nome = d.solicitante_externo ? (d.solicitante_usuario_nome || d.solicitante_nome) : d.solicitante_nome;
  return { id: d.solicitante_id, nome, cpf: d.solicitante_cpf, voallePessoaId: d.solicitante_voalle_pessoa_id };
}
function responsavelDe(d) {
  if (!d.responsavel_id) return null;
  return { id: d.responsavel_id, nome: d.responsavel_nome, cpf: d.responsavel_cpf, voallePessoaId: d.responsavel_voalle_pessoa_id };
}

// Mensagem digitada no andamento (novos eventos guardam em dados.mensagem; antigos: texto após a 1ª linha)
function mensagemDoAndamento(e) {
  if (e.dados && typeof e.dados.mensagem === 'string') return e.dados.mensagem;
  const linhas = String(e.texto || '').split('\n');
  return linhas.slice(1).join('\n').trim();
}

// Andamentos relevantes: encaminhamentos ao suporte de terceiros e a conclusão (após a última reabertura)
async function andamentosRelevantes(demandaId) {
  const { rows } = await db.query(
    `SELECT e.*, u.nome AS autor_nome, t.nome AS status_nome, t.encerra
       FROM eventos e
       LEFT JOIN usuarios u ON u.id = e.autor_id
       LEFT JOIN tipos_andamento t ON t.id = (e.dados->>'statusId')::int
      WHERE e.demanda_id = $1 AND e.tipo IN ('andamento', 'reabertura')
      ORDER BY e.criado_em, e.id`,
    [demandaId]
  );
  const suporte = [];
  let conclusao = null;
  for (const e of rows) {
    if (e.tipo === 'reabertura') { conclusao = null; continue; }
    if (e.encerra) conclusao = e;
    else if (/suporte/i.test(e.status_nome || '')) suporte.push(e);
  }
  return { suporte, conclusao };
}

function blocoAndamento(titulo, e) {
  const msg = mensagemDoAndamento(e) || '(sem mensagem)';
  return `${titulo} (${fmtDataHora(e.criado_em)} – ${e.autor_nome || 'Sistema'}):\n${msg}`;
}

// Descrição enviada à Voalle: demanda do solicitante + suporte de terceiros + solução
async function montarDescricao(d, observacao = '') {
  const { suporte, conclusao } = await andamentosRelevantes(d.id);
  const partes = [
    `Demanda #${d.id} – Mais System (equipe ${d.equipe_nome})`,
    `Solicitante: ${d.solicitante_nome}${d.solicitante_equipe ? ' – ' + d.solicitante_equipe : ''}`,
    `Título: ${d.titulo}`,
    '',
    `DEMANDA DO SOLICITANTE:\n${d.descricao}`,
  ];
  for (const e of suporte) partes.push('', blocoAndamento('ENCAMINHADO AO SUPORTE DE TERCEIROS', e));
  if (conclusao) partes.push('', blocoAndamento('SOLUÇÃO', conclusao));
  if (observacao) partes.push('', `OBSERVAÇÃO:\n${observacao}`);
  return partes.join('\n');
}

// Coloca o responsável da demanda como responsável da solicitação na Voalle
async function sincronizarResponsavel(d, ctx) {
  const resp = responsavelDe(d);
  if (!resp || !d.voalle_protocolo) return null;
  const responsavelPessoaId = await pessoaIdDoUsuario(resp, 'responsável', ctx);
  const atual = await voalle.consultarSolicitacao({ protocolo: d.voalle_protocolo, assignmentId: d.voalle_assignment_id }, ctx);
  if (atual.responsavelId === responsavelPessoaId) return `${resp.nome} já é o responsável na Voalle.`;
  if (!atual.equipeId) throw new VoalleErro('A Voalle não informou a equipe atual da solicitação.');
  await voalle.definirResponsavel({
    assignmentId: d.voalle_assignment_id,
    equipeId: atual.equipeId,
    responsavelPessoaId,
    texto: `Responsável definido pelo Mais System: ${resp.nome} (demanda #${d.id}).`,
  }, ctx);
  return `Responsável na Voalle: ${resp.nome}.`;
}

// Executa uma sincronização com a Voalle e registra no histórico (sem travar a ação do usuário).
// Falhas sempre viram evento interno; sucessos só quando registrarSucesso = true (evita poluir o histórico).
async function sincronizar(d, autorId, descricao, fn, { registrarSucesso = true } = {}) {
  if (!d.voalle_protocolo || !voalle.estaConfigurada()) return null;
  const ctx = { usuarioId: autorId, demandaId: d.id };
  try {
    const resultado = await fn(ctx);
    if (resultado && registrarSucesso) {
      await registrarEvento(db, { demandaId: d.id, autorId, tipo: 'voalle_sync', interno: true, texto: `${descricao}: ${resultado}` });
    }
    return { ok: true, msg: registrarSucesso ? resultado : null };
  } catch (err) {
    await registrarEvento(db, {
      demandaId: d.id, autorId, tipo: 'voalle_falha', interno: true,
      texto: `${descricao} (protocolo ${d.voalle_protocolo}) não foi feita: ${err.message}`,
    });
    return { ok: false, msg: err.message };
  }
}

async function usuarioPorId(id) {
  if (!id) return null;
  const { rows: [u] } = await db.query('SELECT id, nome, cpf, voalle_pessoa_id FROM usuarios WHERE id = $1', [id]);
  return u ? { id: u.id, nome: u.nome, cpf: u.cpf, voallePessoaId: u.voalle_pessoa_id } : null;
}

// Registra um relato na solicitação, assinado por quem fez a ação (pelo CPF).
// Se essa pessoa não tiver usuário de sistema na Voalle, a API recusa (ACT_AS_UNRESOLVED) e o relato
// sai em nome do usuário integrador, com o nome do autor no texto.
function relatar(d, autorId, cabecalho, corpo, { statusId = null, registrarSucesso = false, descricao = 'Relato na Voalle' } = {}) {
  return sincronizar(d, autorId, descricao, async (ctx) => {
    const autor = await usuarioPorId(autorId);
    const autorPessoaId = autor ? await pessoaIdDoUsuario(autor, 'autor', ctx).catch(() => null) : null;
    const texto = `${cabecalho} (demanda #${d.id})${autor ? ` – ${autor.nome}` : ''}:\n${corpo || '(sem texto)'}`;
    const base = { assignmentId: d.voalle_assignment_id, protocolo: d.voalle_protocolo, descricao: texto, statusId };
    let r;
    try {
      r = await voalle.adicionarRelato({ ...base, autorPessoaId }, ctx);
    } catch (err) {
      if (!autorPessoaId || !/ACT_AS/i.test(err.message)) throw err;
      r = await voalle.adicionarRelato(base, ctx);
    }
    return `relato ${r.relatoId || ''} registrado${statusId ? ` e status alterado (${statusId})` : ''}.`.replace('  ', ' ');
  }, { registrarSucesso });
}

function notaImagens(qtd) {
  return qtd ? `\n(${qtd} ${qtd > 1 ? 'imagens anexadas' : 'imagem anexada'} no Mais System)` : '';
}

// Depois de triagem/assumir: atualiza o responsável na Voalle
function aposMudarResponsavel(d, autorId) {
  return sincronizar(d, autorId, 'Atualização do responsável na Voalle', (ctx) => sincronizarResponsavel(d, ctx));
}

// Triagem: se a categoria (ou subcategoria) tiver código de matriz da Voalle, aplica a matriz na solicitação
// ("Realiza manutenção": a Voalle recalcula tipo, SLA/prazo e GUT). Sem matriz, a triagem vai como relato.
// O prazo digitado na triagem não pode ser enviado como data: vai no texto.
async function aposTriagem(d, autorId, { responsavel, categoria, subcategoria, item = null, peso, prazo }) {
  const nomeCat = [categoria, subcategoria, item].filter(Boolean).map((c) => c.nome).join(' › ');
  const corpo = [
    `Responsável: ${responsavel || 'Sem atendente'}`,
    `Categoria: ${nomeCat}`,
    `Peso: ${peso}`,
    `Prazo definido na triagem: ${prazo}`,
  ].join('\n');
  // Vale a matriz do nível mais específico que tiver código: item > subcategoria > categoria
  const nivel = [item, subcategoria, categoria].find((c) => c && c.voalle_matriz_codigo) || null;
  const matriz = nivel ? nivel.voalle_matriz_codigo : null;
  const tipoCodigo = nivel ? nivel.voalle_tipo_codigo || null : null;

  if (matriz && matriz !== d.voalle_matriz_aplicada) {
    return sincronizar(d, autorId, 'Categorização na Voalle', async (ctx) => {
      await voalle.manutencao({
        protocolo: d.voalle_protocolo, matrizCodigo: matriz, tipoCodigo,
        relato: `Triagem do Mais System (demanda #${d.id})\n${corpo}`,
      }, ctx);
      await db.query('UPDATE demandas SET voalle_matriz_aplicada = $1 WHERE id = $2', [matriz, d.id]);
      return `matriz ${matriz}${tipoCodigo ? ` / tipo ${tipoCodigo}` : ''} aplicada (tipo, SLA e prazo recalculados pela Voalle).`;
    });
  }
  return relatar(d, autorId, 'TRIAGEM', corpo, { descricao: 'Relato da triagem na Voalle' });
}

// Todo andamento vira relato. A conclusão ENCERRA a solicitação na Voalle (status 4), com a solução no relato.
async function aposAndamento(d, autorId, tipo, mensagem, { prazoNovo = null, qtdImagens = 0 } = {}) {
  const suporte = !tipo.encerra && /suporte/i.test(tipo.nome);
  let cabecalho = `ANDAMENTO – ${tipo.nome}`;
  if (tipo.encerra) cabecalho = 'DEMANDA CONCLUÍDA – SOLUÇÃO';
  else if (suporte) cabecalho = 'ENCAMINHADO AO SUPORTE DE TERCEIROS';
  const corpo = (mensagem || '(sem mensagem)') + (prazoNovo ? `\nPrazo alterado para ${prazoNovo}` : '') + notaImagens(qtdImagens);
  const statusId = tipo.encerra ? voalle.padroes().statusConclusaoId || null : null;
  const r = await relatar(d, autorId, cabecalho, corpo, {
    statusId,
    registrarSucesso: tipo.encerra || suporte,
    descricao: tipo.encerra ? (statusId === 4 ? 'Encerramento na Voalle' : 'Relato de conclusão na Voalle') : suporte ? 'Relato de suporte de terceiros na Voalle' : 'Relato de andamento na Voalle',
  });
  if (r && r.ok && statusId === 4) {
    await db.query('UPDATE demandas SET voalle_encerrada_em = now() WHERE id = $1', [d.id]);
  }
  return r;
}

function aposComentario(d, autorId, texto, qtdImagens = 0) {
  return relatar(d, autorId, 'COMENTÁRIO', (texto || '') + notaImagens(qtdImagens), { descricao: 'Relato do comentário na Voalle' });
}

// Apontamento interno: fica SÓ no Mais System (a equipe vê; não vai para a Voalle nem gera e-mail)
function aposApontamento() {
  return null;
}

// Checklist: controle interno da equipe, não vai para a Voalle
function aposChecklist() {
  return null;
}

// Troca de solicitante: a API da Voalle não troca o solicitante de uma solicitação já aberta,
// então a troca (com o motivo) vira relato na solicitação. Sem protocolo, nada a fazer: a abertura já usa o novo solicitante.
function aposMudarSolicitante(d, autorId, corpo) {
  if (!d.voalle_protocolo) return null;
  return relatar(d, autorId, 'SOLICITANTE ALTERADO', corpo, { registrarSucesso: true, descricao: 'Relato da troca de solicitante na Voalle' });
}

// Transferência (outra equipe e/ou pessoa): vira relato na solicitação e, se o responsável mudou, atualiza o
// responsável lá. Sem protocolo, nada a fazer.
async function aposTransferencia(d, autorId, corpo, { responsavelMudou = false, qtdImagens = 0 } = {}) {
  if (!d.voalle_protocolo) return null;
  const r = await relatar(d, autorId, 'TRANSFERÊNCIA', corpo + notaImagens(qtdImagens), { registrarSucesso: true, descricao: 'Relato da transferência na Voalle' });
  if (!responsavelMudou) return r;
  const r2 = await aposMudarResponsavel(d, autorId);
  return r && !r.ok ? r : r2 || r;
}

// Reabertura: a API não reabre solicitação encerrada. Se ela já foi encerrada na Voalle, abre um NOVO protocolo
// (com referência ao anterior); se ainda está aberta, registra só o relato.
async function aposReabertura(d, autorId, statusNome, motivo) {
  if (!d.voalle_protocolo) return d.sem_voalle ? null : abrirAutomatico(d.id, autorId); // "só no sistema" continua fora da Voalle
  if (!d.voalle_encerrada_em) {
    return relatar(d, autorId, `DEMANDA REABERTA – ${statusNome}`, motivo, { descricao: 'Relato da reabertura na Voalle' });
  }
  const anterior = d.voalle_protocolo;
  await db.query(
    `UPDATE demandas SET voalle_protocolo = NULL, voalle_assignment_id = NULL, voalle_enviado_em = NULL,
            voalle_status_integracao = NULL, voalle_matriz_aplicada = NULL, voalle_encerrada_em = NULL WHERE id = $1`,
    [d.id]
  );
  const r = await abrirAutomatico(d.id, autorId, {
    introducao: `REABERTURA da demanda #${d.id} (protocolo anterior ${anterior}, já encerrado na Voalle).\nMotivo: ${motivo}\n\n`,
  });
  if (r && r.ok) return { ok: true, msg: `a solicitação ${anterior} já estava encerrada; foi aberto o novo protocolo ${r.protocolo}.` };
  return r;
}

// Abertura automática: TODA demanda nova abre uma solicitação na Voalle, só com título e descrição
// ("Nova Solicitação - Simplificado"; tipo e local vêm do parâmetro do ERP "Abre Solicitação - Via API").
// Se esse parâmetro não estiver configurado no ERP e a equipe tiver tipo/SLA alternativos
// (Cadastros > Equipes), usa a abertura detalhada com eles.
// forcar = pedido explícito da pessoa (ex.: integrar ao concluir): ignora VOALLE_ABERTURA_AUTOMATICA=false
async function abrirAutomatico(demandaId, autorId, { introducao = '', forcar = false } = {}) {
  if (!voalle.estaConfigurada() || (!forcar && process.env.VOALLE_ABERTURA_AUTOMATICA === 'false')) return null;
  const d = await buscarDemanda(demandaId);
  if (!d || d.voalle_protocolo) return null;
  // Sem solicitante não há CPF para abrir a solicitação: nada é enviado (nem marcado como falha)
  if (d.sem_solicitante) return { ok: false, msg: 'a demanda está sem solicitante. Defina o solicitante antes de integrar à Voalle.' };
  const { rows: [eq] } = await db.query('SELECT * FROM equipes WHERE id = $1', [d.equipe_id]);
  const ctx = { usuarioId: autorId, demandaId: d.id };
  try {
    const pessoaId = await pessoaIdDoUsuario(solicitanteDe(d), 'solicitante', ctx);
    const descricao = introducao + await montarDescricao(d);
    let protocolo;
    let assignmentId = null;
    let modo;
    if (eq && eq.voalle_tipo_id && eq.voalle_sla_id) {
      // Equipe com tipo e SLA definidos: abertura detalhada, que é a única com campo de TÍTULO
      // (na simplificada, a Voalle mostra o nome do tipo no lugar do título)
      const sla = (await voalle.listarSlas(ctx)).find((s) => s.id === eq.voalle_sla_id);
      if (!sla || sla.manual) throw new VoalleErro('O SLA da equipe não existe ou é Manual (Cadastros > Equipes).');
      ({ protocolo, assignmentId } = await voalle.criarSolicitacao({
        pessoaId, tipoId: eq.voalle_tipo_id, slaId: sla.id, slaManual: false, localId: eq.voalle_local_id, prioridade: 0,
        titulo: d.titulo.slice(0, 200), descricao,
      }, ctx));
      modo = 'detalhada (tipo/SLA da equipe, com título)';
    } else {
      try {
        ({ protocolo } = await voalle.abrirSimplificada({ pessoaId, descricao }, ctx));
      } catch (err) {
        if (!/Parâmetros não configurados/i.test(err.message)) throw err;
        throw new VoalleErro('No ERP, falta configurar "Suíte > Configurações > Parâmetros > Service Desk > Abre Solicitação - Via API" (tipo interno e local padrão). Outra opção: definir tipo e SLA para a equipe em Cadastros > Equipes.');
      }
      modo = 'simplificada';
    }
    if (!assignmentId) {
      // A abertura simplificada devolve só o protocolo: busca o assignmentId (necessário para o responsável e os relatos)
      assignmentId = (await voalle.consultarSolicitacao({ protocolo }, ctx).catch(() => ({}))).assignmentId || null;
    }
    await db.transacao(async (client) => {
      await client.query(
        `UPDATE demandas SET voalle_protocolo = $1, voalle_assignment_id = $2, voalle_enviado_em = now(),
                voalle_status_integracao = 'enviado', precisa_voalle = TRUE, sem_voalle = FALSE WHERE id = $3`,
        [protocolo, assignmentId, d.id]
      );
      await registrarEvento(client, {
        demandaId: d.id, autorId, tipo: 'voalle_envio',
        texto: `Solicitação aberta automaticamente na Voalle. Protocolo: ${protocolo}`,
        dados: { protocolo, assignmentId, pessoaId, modo, automatico: true },
      });
    });
    // Reabertura com responsável já definido: coloca o responsável no novo protocolo
    const atualizada = await buscarDemanda(d.id);
    if (atualizada.responsavel_id) await sincronizar(atualizada, autorId, 'Atualização do responsável na Voalle', (c) => sincronizarResponsavel(atualizada, c));
    return { ok: true, protocolo };
  } catch (err) {
    await db.transacao(async (client) => {
      await client.query("UPDATE demandas SET voalle_status_integracao = 'falha', precisa_voalle = TRUE WHERE id = $1", [d.id]);
      await registrarEvento(client, {
        demandaId: d.id, autorId, tipo: 'voalle_falha', interno: true,
        texto: `A abertura automática na Voalle falhou: ${err.message} A equipe pode enviar pelo botão "Enviar para a Voalle".`,
      });
    });
    return { ok: false, msg: err.message };
  }
}

// Edição de título/descrição: só é permitida antes da Voalle (sem protocolo), então não há o que enviar.
// Quando a demanda for enviada depois, a descrição sai com o texto atual (montarDescricao).
function aposEdicao() {
  return null;
}

// ---------- Envio pela triagem ----------
// O envio manual à Voalle não tem formulário: tipo, prioridade e prazo vêm da triagem.
// Por isso só dá para enviar depois da triagem (e com solicitante). Devolve o motivo do bloqueio ou null.
function faltaParaEnviar(d) {
  if (d.sem_solicitante) return 'A demanda está sem solicitante. Defina o solicitante (Dados > Definir solicitante) antes de enviar à Voalle.';
  if (!triagemFeita(d)) return 'Faça a triagem primeiro: o tipo, a prioridade e o prazo da solicitação na Voalle vêm dela.';
  return null;
}

// Prioridade da Voalle a partir do peso da triagem: 1–2 Normal, 3 Média, 4–5 Alta
function prioridadeDoPeso(peso) {
  return peso >= 4 ? 2 : peso === 3 ? 1 : 0;
}

// Níveis de categoria da demanda, do mais específico ao mais geral (item > subcategoria > categoria)
async function niveisCategoria(d) {
  const ids = [d.item_id, d.subcategoria_id, d.categoria_id].filter(Boolean);
  if (!ids.length) return [];
  const { rows } = await db.query('SELECT * FROM categorias WHERE id = ANY($1::int[])', [ids]);
  return ids.map((id) => rows.find((c) => c.id === id)).filter(Boolean);
}

const enviando = new Set(); // evita dois envios simultâneos da mesma demanda

// Cria a solicitação na Voalle com os dados da triagem:
// - tipo: código do tipo do nível de categoria mais específico que tiver (Cadastros > Categorias);
//   sem código, o tipo da equipe (Cadastros > Equipes) e, por fim, VOALLE_TIPO_PADRAO;
// - prioridade: pelo peso; prazo: o da triagem (SLA VOALLE_SLA_PADRAO, Manual); local: o da equipe ou VOALLE_LOCAL_PADRAO;
// - se a categoria tiver matriz, aplica a matriz em seguida (como na triagem de uma demanda já enviada).
// reenvio = true cria um protocolo NOVO para quem já tem (escolha explícita, com confirmação).
async function enviarPelaTriagem(demandaId, autorId, { reenvio = false } = {}) {
  if (!voalle.estaConfigurada()) return { ok: false, msg: 'A integração com a Voalle não está configurada no .env.' };
  const d = await buscarDemanda(demandaId);
  if (!d) return { ok: false, msg: 'Demanda não encontrada.' };
  if (d.voalle_protocolo && !reenvio) return { ok: false, msg: `A demanda já tem o protocolo ${d.voalle_protocolo}.` };
  const falta = faltaParaEnviar(d);
  if (falta) return { ok: false, msg: falta };
  if (enviando.has(d.id)) return { ok: false, msg: 'Já existe um envio em andamento para esta demanda.' };
  enviando.add(d.id);
  const ctx = { usuarioId: autorId, demandaId: d.id };
  try {
    const { rows: [eq] } = await db.query('SELECT * FROM equipes WHERE id = $1', [d.equipe_id]);
    const niveis = await niveisCategoria(d);
    const nivelTipo = niveis.find((c) => c.voalle_tipo_codigo) || null;
    const nivelMatriz = niveis.find((c) => c.voalle_matriz_codigo) || null;
    const p = voalle.padroes();

    const [tipos, slas] = await Promise.all([voalle.listarTiposSolicitacao(ctx), voalle.listarSlas(ctx)]);
    let tipo;
    if (nivelTipo) {
      const codigo = String(nivelTipo.voalle_tipo_codigo).trim().toUpperCase();
      tipo = tipos.find((t) => String(t.codigo || '').trim().toUpperCase() === codigo);
      if (!tipo) throw new VoalleErro(`O tipo de solicitação "${nivelTipo.voalle_tipo_codigo}" da categoria ${nivelTipo.nome} não existe na Voalle (Cadastros > Categorias).`);
    } else {
      const tipoId = (eq && eq.voalle_tipo_id) || p.tipoId;
      tipo = tipoId ? tipos.find((t) => t.id === tipoId) : null;
      if (!tipo) throw new VoalleErro('Não há tipo de solicitação para esta categoria: informe o código do tipo na categoria (Cadastros > Categorias), o tipo da equipe (Cadastros > Equipes) ou VOALLE_TIPO_PADRAO no .env.');
    }
    const sla = slas.find((s) => s.id === p.slaId);
    if (!sla) throw new VoalleErro(`SLA ${p.slaId} (VOALLE_SLA_PADRAO) não encontrado na Voalle.`);
    const prioridade = prioridadeDoPeso(d.peso);
    const pessoaId = await pessoaIdDoUsuario(solicitanteDe(d), 'solicitante', ctx);
    const localId = (eq && eq.voalle_local_id) || p.localId || null;

    const { protocolo, assignmentId } = await voalle.criarSolicitacao({
      pessoaId, tipoId: tipo.id, slaId: sla.id, slaManual: sla.manual, prazoFinal: d.prazo, localId, prioridade,
      titulo: d.titulo.slice(0, 200), descricao: await montarDescricao(d),
    }, ctx);
    const nomePrio = (voalle.PRIORIDADES.find((x) => x.id === prioridade) || {}).nome || prioridade;
    await db.transacao(async (client) => {
      await client.query(
        `UPDATE demandas SET voalle_protocolo = $1, voalle_assignment_id = $2, voalle_enviado_em = now(),
                voalle_status_integracao = 'enviado', precisa_voalle = TRUE, sem_voalle = FALSE,
                voalle_matriz_aplicada = NULL, voalle_encerrada_em = NULL, triagem_voalle_erro = NULL WHERE id = $3`,
        [protocolo, assignmentId, d.id]
      );
      await registrarEvento(client, {
        demandaId: d.id, autorId, tipo: 'voalle_envio',
        texto: `Solicitação criada na Voalle com os dados da triagem. Protocolo: ${protocolo}${reenvio ? ` (reenvio; protocolo anterior ${d.voalle_protocolo})` : ''}\nTipo: ${tipo.nome} · Prioridade: ${nomePrio} · Prazo: ${fmtData(d.prazo)}`,
        dados: { protocolo, assignmentId, pessoaId, tipoId: tipo.id, slaId: sla.id, localId, prioridade, reenvio, pelaTriagem: true },
      });
    });

    const enviada = await buscarDemanda(d.id);
    const avisos = [];
    // Responsável na Voalle = responsável da demanda
    if (enviada.responsavel_id) {
      const r = await sincronizar(enviada, autorId, 'Atualização do responsável na Voalle', (c) => sincronizarResponsavel(enviada, c));
      if (r && !r.ok) avisos.push(`Não foi possível definir o responsável na Voalle: ${r.msg}`);
    }
    // Matriz da categoria (a Voalle recalcula tipo, SLA/prazo e GUT)
    if (nivelMatriz) {
      const matriz = nivelMatriz.voalle_matriz_codigo;
      const r = await sincronizar(enviada, autorId, 'Categorização na Voalle', async (c) => {
        await voalle.manutencao({
          protocolo, matrizCodigo: matriz, tipoCodigo: nivelMatriz.voalle_tipo_codigo || null,
          relato: `Triagem do Mais System (demanda #${d.id})`,
        }, c);
        await db.query('UPDATE demandas SET voalle_matriz_aplicada = $1 WHERE id = $2', [matriz, d.id]);
        return `matriz ${matriz} aplicada (tipo, SLA e prazo recalculados pela Voalle).`;
      });
      if (r && !r.ok) avisos.push(`A matriz ${matriz} não foi aplicada: ${r.msg}`);
    }
    require('./email').voalleCriada(enviada).catch(console.error);
    return { ok: !avisos.length, protocolo, msg: `Solicitação criada na Voalle. Protocolo ${protocolo}.${avisos.length ? ' ⚠️ ' + avisos.join(' ') : ''}` };
  } catch (err) {
    await db.transacao(async (client) => {
      if (!reenvio) await client.query("UPDATE demandas SET voalle_status_integracao = 'falha', precisa_voalle = TRUE WHERE id = $1", [d.id]);
      await registrarEvento(client, {
        demandaId: d.id, autorId, tipo: 'voalle_falha', interno: true,
        texto: `O envio à Voalle${reenvio ? ' (reenvio)' : ''} falhou: ${err.message}`,
      });
    });
    return { ok: false, msg: `Falha no envio à Voalle: ${err.message}` };
  } finally {
    enviando.delete(d.id);
  }
}

// Exclusão (lixeira): se a solicitação ainda está aberta na Voalle, registra a exclusão como relato
// e muda o status para Cancelamento (VOALLE_STATUS_CANCELAMENTO). Sem o status configurado, fica só o relato.
async function aposExclusao(d, autorId, motivo) {
  if (!d.voalle_protocolo || d.voalle_encerrada_em) return null;
  const statusId = voalle.padroes().statusCancelamentoId || null;
  const r = await relatar(d, autorId, 'DEMANDA EXCLUÍDA NO MAIS SYSTEM', `Motivo: ${motivo}`, {
    statusId,
    registrarSucesso: true,
    descricao: statusId ? 'Cancelamento na Voalle' : 'Relato da exclusão na Voalle',
  });
  if (r && r.ok && statusId) {
    await db.query('UPDATE demandas SET voalle_encerrada_em = now() WHERE id = $1', [d.id]);
  }
  return r ? { ...r, cancelada: !!(r.ok && statusId) } : r;
}

// ---------- Verificação dos vínculos categoria × matriz (Cadastros > Categorias) ----------
// A API da Voalle não lista as matrizes, então não dá para perguntar se um código existe. A prova é o resultado
// real das vezes em que a triagem aplicou a matriz numa solicitação (voalle_logs, operação manutencao_matriz).
// Também confere o cadastro: código repetido e código de tipo que não existe na Voalle.
// Devolve { porId: { [id]: { situacao: 'ok'|'erro'|'pendente'|'sem', texto, detalhe } }, resumo, avisos }.
async function verificarMatrizes(categorias, ctx = {}) {
  const ativas = categorias.filter((c) => c.ativo);
  const cod = (v) => String(v || '').trim();
  const { rows: usos } = await db.query(
    `SELECT DISTINCT ON (requisicao->>'solicitationServiceMatrixCode')
            requisicao->>'solicitationServiceMatrixCode' AS codigo, sucesso, erro, criado_em
       FROM voalle_logs
      WHERE operacao = 'manutencao_matriz' AND requisicao ? 'solicitationServiceMatrixCode'
      ORDER BY requisicao->>'solicitationServiceMatrixCode', criado_em DESC`
  );
  const ultimoUso = new Map(usos.map((u) => [cod(u.codigo), u]));

  const porCodigo = new Map();
  for (const c of ativas) {
    const m = cod(c.voalle_matriz_codigo);
    if (m) porCodigo.set(m, (porCodigo.get(m) || []).concat(c));
  }

  // Tipos: só consulta a Voalle se alguma categoria tiver código de tipo (a lista fica em cache por 10 minutos)
  const avisos = [];
  let tiposVoalle = null;
  if (ativas.some((c) => cod(c.voalle_tipo_codigo))) {
    if (!voalle.estaConfigurada()) avisos.push('A integração com a Voalle não está configurada: os códigos de tipo não foram conferidos.');
    else {
      try {
        tiposVoalle = new Set((await voalle.listarTiposSolicitacao(ctx)).map((t) => cod(t.codigo).toUpperCase()));
      } catch (err) {
        avisos.push(`Não foi possível consultar os tipos de solicitação na Voalle: ${err.message}`);
      }
    }
  }

  const porId = {};
  const resumo = { ok: 0, erro: 0, pendente: 0, sem: 0 };
  for (const c of ativas) {
    const m = cod(c.voalle_matriz_codigo);
    const tipo = cod(c.voalle_tipo_codigo);
    let r;
    if (!m) {
      r = { situacao: 'sem', texto: 'Sem código', detalhe: 'A triagem usa o código do nível acima, se houver; senão vai só como relato.' };
    } else if (porCodigo.get(m).length > 1) {
      const outras = porCodigo.get(m).filter((x) => x.id !== c.id).map((x) => x.nome).join(', ');
      r = { situacao: 'erro', texto: 'Código repetido', detalhe: `O código ${m} também está em: ${outras}. Cada categoria precisa da sua matriz.` };
    } else if (tipo && tiposVoalle && !tiposVoalle.has(tipo.toUpperCase())) {
      r = { situacao: 'erro', texto: 'Tipo inexistente', detalhe: `O tipo ${tipo} não existe (ou não é interno/ativo) na Voalle.` };
    } else if (ultimoUso.has(m)) {
      const u = ultimoUso.get(m);
      r = u.sucesso
        ? { situacao: 'ok', texto: 'Vinculada', detalhe: `Confirmada pela Voalle em ${fmtDataHora(u.criado_em)}.` }
        : { situacao: 'erro', texto: 'Erro na Voalle', detalhe: `Última tentativa em ${fmtDataHora(u.criado_em)}: ${u.erro || 'erro sem mensagem'}` };
    } else {
      r = { situacao: 'pendente', texto: 'Não testada', detalhe: 'Nenhuma triagem aplicou esta matriz ainda. A confirmação vem na primeira triagem que usar a categoria.' };
    }
    porId[c.id] = r;
    resumo[r.situacao] += 1;
  }
  return { porId, resumo, avisos };
}

module.exports = {
  verificarMatrizes,
  pessoaIdDoUsuario, solicitanteDe, responsavelDe, montarDescricao,
  sincronizarResponsavel, aposMudarResponsavel, aposTriagem, aposAndamento, aposComentario, aposApontamento, aposChecklist,
  aposReabertura, aposMudarSolicitante, aposTransferencia, abrirAutomatico,
  faltaParaEnviar, prioridadeDoPeso, enviarPelaTriagem, aposExclusao, aposEdicao,
};
