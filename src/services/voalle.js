// Módulo de integração com a API da Voalle ("API's para Terceiros - ERPVoalle").
//
// Autenticação:  POST {VOALLE_AUTH_URL}  (porta 45700, /connect/token)
// Demais chamadas: {VOALLE_BASE_URL}/...  (porta 45715, /external/integrations/thirdparty)
// As respostas vêm no envelope { success, messages, response } e erros de negócio
// voltam com HTTP 200 e success = false; por isso sempre conferimos "success".
// Todas as chamadas são gravadas na tabela voalle_logs (sem senhas/tokens).

const db = require('../db');

class VoalleErro extends Error {
  constructor(mensagem, { status = null, resposta = null } = {}) {
    super(mensagem);
    this.name = 'VoalleErro';
    this.status = status;
    this.resposta = resposta;
  }
}

// Status de solicitação aceitos na abertura (documentação Voalle)
const STATUS_ABERTURA = 1;
// matrixType = 2 identifica solicitação Interna
const MATRIZ_INTERNA = 2;
// Prioridades aceitas na abertura: faixa Normal–Alta
const PRIORIDADES = [
  { id: 0, nome: 'Normal' },
  { id: 1, nome: 'Média' },
  { id: 2, nome: 'Alta' },
];

function cfg() {
  const env = process.env;
  return {
    baseUrl: (env.VOALLE_BASE_URL || '').replace(/\/$/, ''),
    authUrl: env.VOALLE_AUTH_URL || '',
    clientId: env.VOALLE_CLIENT_ID || '',
    clientSecret: env.VOALLE_CLIENT_SECRET || '',
    syndata: env.VOALLE_SYNDATA || '',
    scope: env.VOALLE_SCOPE || 'syngw',
    timeoutMs: Number(env.VOALLE_TIMEOUT_MS) || 20000,
  };
}

function estaConfigurada() {
  const c = cfg();
  return !!(c.baseUrl && c.authUrl && c.clientId && c.clientSecret && c.syndata);
}

// Valores padrão do formulário de envio (definidos no .env)
function padroes() {
  const n = (v) => (v && /^\d+$/.test(v) ? Number(v) : null);
  return {
    tipoId: n(process.env.VOALLE_TIPO_PADRAO),
    slaId: n(process.env.VOALLE_SLA_PADRAO) ?? 99,
    localId: n(process.env.VOALLE_LOCAL_PADRAO),
    // Encaminhamento usado para definir o responsável na Voalle
    motivoEncaminhamentoId: n(process.env.VOALLE_MOTIVO_ENCAMINHAMENTO) ?? 1034,
    statusEncaminhamentoId: n(process.env.VOALLE_STATUS_ENCAMINHAMENTO) ?? 2,
    // Status aplicado na conclusão: padrão 4 (Encerramento); "0" = só registra o relato
    statusConclusaoId: n(process.env.VOALLE_STATUS_CONCLUSAO) ?? 4,
    // Status aplicado quando a demanda é excluída com a solicitação aberta: padrão 8 (Cancelamento); "0" = só registra o relato
    statusCancelamentoId: n(process.env.VOALLE_STATUS_CANCELAMENTO) ?? 8,
  };
}

// ---------- Log ----------

const CAMPOS_SENSIVEIS = /(senha|password|secret|token|authorization|syndata)/i;
function limpar(obj) {
  if (obj == null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(limpar);
  const saida = {};
  for (const [k, v] of Object.entries(obj)) saida[k] = CAMPOS_SENSIVEIS.test(k) ? '***' : limpar(v);
  return saida;
}

// Listas grandes (tipos, SLAs...) são resumidas no log para não encher o banco
function resumirResposta(resposta) {
  if (resposta && typeof resposta === 'object' && resposta.response && Array.isArray(resposta.response.data)) {
    return { ...resposta, response: { ...resposta.response, data: `[${resposta.response.data.length} registros]` } };
  }
  return resposta;
}

async function gravarLog({ ctx = {}, operacao, metodo, url, requisicao, resposta, status, sucesso, erro }) {
  try {
    let corpoResp = null;
    if (resposta !== undefined) {
      corpoResp = typeof resposta === 'string' ? { texto: resposta.slice(0, 4000) } : limpar(resumirResposta(resposta));
    }
    await db.query(
      `INSERT INTO voalle_logs (demanda_id, usuario_id, operacao, metodo, url, requisicao, resposta, http_status, sucesso, erro)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [ctx.demandaId || null, ctx.usuarioId || null, operacao, metodo, url,
        requisicao ? JSON.stringify(limpar(requisicao)) : null,
        corpoResp ? JSON.stringify(corpoResp) : null,
        status || null, sucesso, erro || null]
    );
  } catch (err) {
    console.error('Falha ao gravar voalle_logs:', err.message);
  }
}

// ---------- Token ----------

let tokenCache = { valor: null, expiraEm: 0 };

async function lerCorpo(resp) {
  const texto = await resp.text();
  try { return texto ? JSON.parse(texto) : null; } catch { return texto; }
}

async function obterToken({ forcar = false } = {}) {
  if (!estaConfigurada()) throw new VoalleErro('Integração com a Voalle não configurada (.env).');
  if (!forcar && tokenCache.valor && Date.now() < tokenCache.expiraEm) return tokenCache.valor;

  const c = cfg();
  const form = new URLSearchParams({
    grant_type: 'client_credentials',
    scope: c.scope,
    client_id: c.clientId,
    client_secret: c.clientSecret,
    syndata: c.syndata,
  });

  let resp;
  try {
    resp = await fetch(c.authUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: form,
      signal: AbortSignal.timeout(c.timeoutMs),
    });
  } catch (err) {
    await gravarLog({ operacao: 'autenticar', metodo: 'POST', url: c.authUrl, sucesso: false, erro: err.message });
    throw new VoalleErro(`Não foi possível conectar à Voalle: ${err.message}`);
  }
  const corpo = await lerCorpo(resp);
  if (!resp.ok || !corpo || !corpo.access_token) {
    const motivo = (corpo && (corpo.error_description || corpo.error_reason || corpo.error)) || `HTTP ${resp.status}`;
    await gravarLog({ operacao: 'autenticar', metodo: 'POST', url: c.authUrl, resposta: corpo, status: resp.status, sucesso: false, erro: motivo });
    throw new VoalleErro(`Falha na autenticação com a Voalle: ${motivo}`, { status: resp.status, resposta: corpo });
  }
  const expiraSeg = Number(corpo.expires_in) || 3600;
  tokenCache = { valor: corpo.access_token, expiraEm: Date.now() + (expiraSeg - 60) * 1000 };
  return tokenCache.valor;
}

// ---------- Chamada genérica ----------

function mensagens(corpo) {
  if (!corpo) return 'sem resposta';
  if (typeof corpo === 'string') return corpo.slice(0, 300);
  if (Array.isArray(corpo.messages) && corpo.messages.length) {
    return corpo.messages.map((m) => (m && typeof m === 'object' ? m.message : m)).join(' ');
  }
  return corpo.message || corpo.error_description || corpo.error || 'erro não informado';
}

async function chamar(operacao, metodo, caminho, { query, body, ctx, registrar = true, validar = null } = {}) {
  const c = cfg();
  const url = new URL(c.baseUrl + caminho);
  if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);

  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    const token = await obterToken({ forcar: tentativa > 1 });
    let resp;
    try {
      resp = await fetch(url, {
        method: metodo,
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : (metodo === 'POST' ? '{}' : undefined),
        signal: AbortSignal.timeout(c.timeoutMs),
      });
    } catch (err) {
      await gravarLog({ ctx, operacao, metodo, url: url.toString(), requisicao: body || query, sucesso: false, erro: err.message });
      throw new VoalleErro(`Não foi possível conectar à Voalle: ${err.message}`);
    }

    // Token expirado/revogado: renova e tenta uma única vez de novo
    if (resp.status === 401 && tentativa === 1) continue;

    const corpo = await lerCorpo(resp);
    const erroNegocio = resp.ok && corpo && typeof corpo === 'object' && validar ? validar(corpo.response) : null;
    const sucesso = resp.ok && !!corpo && typeof corpo === 'object' && corpo.success !== false && !erroNegocio;
    if (registrar || !sucesso) {
      await gravarLog({
        ctx, operacao, metodo, url: url.toString(), requisicao: body || query, resposta: corpo,
        status: resp.status, sucesso, erro: sucesso ? null : (erroNegocio || mensagens(corpo)),
      });
    }
    if (!sucesso) {
      throw new VoalleErro(`A Voalle recusou a operação: ${erroNegocio || mensagens(corpo)}`, { status: resp.status, resposta: corpo });
    }
    return corpo.response;
  }
  throw new VoalleErro('Falha de autenticação com a Voalle.');
}

// Busca todas as páginas de um endpoint paginado (máximo 100 registros por página)
async function listarTudo(operacao, caminho, query = {}, ctx) {
  let pagina = 1;
  let totalPaginas = 1;
  const itens = [];
  do {
    const r = await chamar(operacao, 'GET', caminho, { query: { ...query, Page: pagina, PageSize: 100 }, ctx, registrar: pagina === 1 });
    itens.push(...((r && r.data) || []));
    totalPaginas = (r && r.totalPages) || 1;
    pagina += 1;
  } while (pagina <= totalPaginas && pagina <= 20);
  return itens;
}

// Cache de 10 minutos para as listas (respeita os limites de uso da API)
const cache = new Map();
async function comCache(chave, fn) {
  const item = cache.get(chave);
  if (item && Date.now() < item.expira) return item.valor;
  const valor = await fn();
  cache.set(chave, { valor, expira: Date.now() + 10 * 60 * 1000 });
  return valor;
}
function limparCache() { cache.clear(); }

// ---------- Listas para o formulário ----------

// Tipos de solicitação INTERNOS e ativos, ordenados por equipe e título
async function listarTiposSolicitacao(ctx) {
  return comCache('tipos', async () => {
    const itens = await listarTudo('listar_tipos', '/incidenttypespaged', {}, ctx);
    return itens
      .filter((t) => t.solicitationType === MATRIZ_INTERNA && t.active !== false)
      .map((t) => ({
        id: t.id,
        codigo: t.code,
        nome: (t.title || '').trim(),
        equipe: t.team ? `${t.team.code} – ${(t.team.title || '').trim()}` : 'Sem equipe',
        equipeCodigo: t.team ? t.team.code : null,
      }))
      .sort((a, b) => a.equipe.localeCompare(b.equipe, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'));
  });
}

async function listarSlas(ctx) {
  return comCache('slas', async () => {
    const itens = await listarTudo('listar_slas', '/servicelevelagreementpaged', {}, ctx);
    return itens
      .filter((s) => s.active !== false)
      .map((s) => {
        const tipo = s.serviceLevelAgreementType ? s.serviceLevelAgreementType.title : '';
        return {
          id: s.id,
          nome: `${(s.description || s.title || s.code || '').trim()}${tipo ? ` (${tipo})` : ''}`,
          manual: /manual/i.test(tipo) || s.id === 99,
        };
      });
  });
}

async function listarLocais(ctx) {
  return comCache('locais', async () => {
    const itens = await listarTudo('listar_locais', '/companiesplacespaged', {}, ctx);
    return itens.map((l) => ({ id: l.id, nome: `${l.code ? l.code + ' – ' : ''}${(l.description || '').trim()}${l.city ? ` (${l.city})` : ''}` }));
  });
}

// ---------- Pessoas ----------

// Busca pessoa (cliente ou colaborador) por CPF/CNPJ. Retorna null se não existir.
async function buscarPessoaPorDocumento(documento, ctx) {
  const txId = String(documento || '').replace(/\D/g, '');
  if (txId.length !== 11 && txId.length !== 14) throw new VoalleErro('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).');
  try {
    const p = await chamar('buscar_pessoa', 'GET', `/people/txid/${txId}`, { query: { includeNonClients: 'true' }, ctx });
    if (!p) return null;
    return { id: p.id, nome: p.name, cliente: !!p.client, documento: txId };
  } catch (err) {
    if (/não encontrad/i.test(err.message)) return null;
    throw err;
  }
}

// ---------- Solicitação ----------

// dados: { pessoaId, clienteId, tipoId, slaId, slaManual, prazoFinal (AAAA-MM-DD), localId, prioridade, titulo, descricao }
async function criarSolicitacao(dados, ctx) {
  const body = {
    incidentStatusId: STATUS_ABERTURA,
    personId: dados.pessoaId,
    incidentTypeId: dados.tipoId,
    serviceLevelAgreementId: dados.slaId,
    matrixType: MATRIZ_INTERNA,
    assignment: {
      title: dados.titulo,
      description: dados.descricao,
      priority: dados.prioridade,
      report: {}, // abertura (status 1) não pode levar relato
    },
  };
  if (dados.clienteId) body.clientId = dados.clienteId;
  if (dados.localId) body.assignment.companyPlaceId = dados.localId;
  if (dados.slaManual) body.assignment.finalDate = `${dados.prazoFinal}T18:00:00`;

  const r = await chamar('criar_solicitacao', 'POST', '/opendetailedsolicitation', { body, ctx });
  if (!r || !r.protocol) throw new VoalleErro('A Voalle respondeu, mas não devolveu o número do protocolo.', { resposta: r });
  return { protocolo: String(r.protocol), assignmentId: r.assignmentId || null };
}

// Dados atuais da solicitação na Voalle (status, progresso, equipe, responsável)
async function consultarSolicitacao({ protocolo, assignmentId }, ctx) {
  const r = await chamar('consultar_status', 'POST', '/projects/getsolicitationdata', {
    query: assignmentId ? { assignmentId } : { protocol: protocolo }, ctx,
  });
  if (!r) throw new VoalleErro('Solicitação não encontrada na Voalle.');
  const nome = (x) => (x && typeof x === 'object' ? (x.title || x.name || x.description) : x) || null;
  return {
    status: nome(r.incidentStatus),
    statusId: r.incidentStatusId ?? null,
    progresso: r.progress ?? null,
    equipe: nome(r.team),
    equipeId: r.teamId ?? null,
    responsavel: nome(r.responsible),
    responsavelId: r.responsibleId ?? null,
    assignmentId: r.assignmentId ?? null,
  };
}

// Define o responsável (atendente) da solicitação: encaminha para a MESMA equipe com o novo responsável
async function definirResponsavel({ assignmentId, equipeId, responsavelPessoaId, texto }, ctx) {
  const p = padroes();
  await chamar('definir_responsavel', 'POST', '/projects/solicitation/forward', {
    body: {
      assignmentId,
      teamId: equipeId,
      responsibleId: responsavelPessoaId,
      routingMotiveId: p.motivoEncaminhamentoId,
      incidentStatusId: p.statusEncaminhamentoId,
      motive: texto,
    },
    ctx,
  });
}

// Adiciona um relato na solicitação (opcionalmente mudando o status). autorPessoaId = quem assina o relato.
async function adicionarRelato({ assignmentId, protocolo, descricao, statusId, autorPessoaId }, ctx) {
  const body = {
    description: descricao,
    notificationTarget: 0,
    privateReport: true,
  };
  if (assignmentId) body.assignmentId = assignmentId; else body.protocol = Number(protocolo);
  if (statusId) body.incidentStatusId = statusId;
  if (autorPessoaId) body.actAsPersonId = autorPessoaId;
  const r = await chamar('adicionar_relato', 'POST', '/projects/createsolicitationreport', { body, ctx });
  return { relatoId: r && r.reportId };
}

// Abertura simplificada ("Nova Solicitação - Simplificado"): só descrição e solicitante.
// O tipo e o local vêm do parâmetro do ERP "Service Desk > Abre Solicitação - Via API".
// Atenção: responde success:true mesmo com erro; o resultado real está em response.status.
async function abrirSimplificada({ pessoaId, descricao }, ctx) {
  const r = await chamar('abrir_simplificada', 'POST', '/opensolicitation', {
    body: { description: descricao, clientId: pessoaId, close: false },
    ctx,
    validar: (resp) => (!resp || resp.status !== 'OK' ? ((resp && resp.message) || 'a Voalle não confirmou a abertura') : null),
  });
  if (!r.protocol) throw new VoalleErro('A Voalle respondeu, mas não devolveu o número do protocolo.', { resposta: r });
  return { protocolo: String(r.protocol) };
}

// "Realiza manutenção em solicitação": troca a matriz de categorização (recalcula tipo, SLA/prazo e GUT)
async function manutencao({ protocolo, matrizCodigo, tipoCodigo, relato }, ctx) {
  const body = { protocol: String(protocolo), solicitationServiceMatrixCode: matrizCodigo };
  if (tipoCodigo) body.incidentTypeCode = tipoCodigo;
  if (relato) body.report = relato;
  await chamar('manutencao_matriz', 'POST', '/solicitationmaintenance', { body, ctx });
}

module.exports = {
  VoalleErro, PRIORIDADES, estaConfigurada, padroes, obterToken, limparCache,
  listarTiposSolicitacao, listarSlas, listarLocais, buscarPessoaPorDocumento,
  criarSolicitacao, consultarSolicitacao, definirResponsavel, adicionarRelato, abrirSimplificada, manutencao,
};
