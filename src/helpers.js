// Funções de apoio usadas nas rotas e nas telas (EJS)

const TZ = 'America/Sao_Paulo';

const PERFIS = {
  solicitante: 'Solicitante',
  atendente: 'Atendente',
  admin: 'Administrador',
};

const ROTULOS_EVENTO = {
  abertura: 'Abertura',
  triagem: 'Triagem',
  assumir: 'Assumiu a demanda',
  andamento: 'Andamento',
  comentario: 'Comentário',
  apontamento: 'Apontamento interno',
  reabertura: 'Reabertura',
  solicitante: 'Solicitante alterado',
  edicao: 'Título/descrição editados',
  transferencia: 'Transferência',
  checklist: 'Checklist',
  voalle_envio: 'Enviada para a Voalle',
  voalle_falha: 'Falha no envio à Voalle',
  voalle_status: 'Consulta de status na Voalle',
  voalle_sync: 'Atualização na Voalle',
};

const STATUS_INTEGRACAO = {
  pendente: 'Aguardando envio',
  enviado: 'Enviada',
  falha: 'Falha no envio',
};

// Usuário de atendimento (função Atender demandas) em ao menos uma equipe que recebe chamados.
// usuario.equipes_ids = as equipes em que atende (as dele que recebem chamados); usuario.equipe_id = a equipe padrão do
// atendimento (a principal, se atende nela). Todas as equipes da pessoa: usuario.membro_equipes; principal: usuario.equipe_principal_id
function ehEquipe(usuario) {
  return temFuncao(usuario, 'atendimento') && !!usuario.equipe_id;
}

// Pode atender a demanda: precisa ser de UMA DAS equipes em que o usuário atende (usuario_equipes)
// (quem é só da Sistemas não vê as demandas do Marketing, e vice-versa)
function podeAtender(usuario, demanda) {
  if (!ehEquipe(usuario) || !demanda) return false;
  return (usuario.equipes_ids || [usuario.equipe_id]).includes(demanda.equipe_id);
}

// SQL: o usuário (alias.id) é membro da equipe (parâmetro ou expressão). Use junto com sqlTemFuncao('atendimento').
function sqlMembroEquipe(equipe, alias = 'usuarios') {
  return `EXISTS (SELECT 1 FROM usuario_equipes ue WHERE ue.usuario_id = ${alias}.id AND ue.equipe_id = ${equipe})`;
}

// Acompanha a demanda sem ser da equipe: função "Ver todas as demandas" (vê e comenta em qualquer equipe)
// ou supervisor de uma das equipes envolvidas
function podeAcompanhar(usuario, demanda) {
  if (!demanda) return false;
  return temFuncao(usuario, 'demandas.ver_todas') || supervisiona(usuario, demanda);
}

// Supervisor de alguma equipe (Administração > Equipes, tabela equipe_supervisores)
function ehSupervisor(usuario) {
  return !!usuario && (usuario.supervisiona_ids || []).length > 0;
}

// Tela Demandas da equipe (/painel): quem atende numa equipe, supervisiona alguma ou tem "Ver todas as demandas"
function vePainel(usuario) {
  return ehEquipe(usuario) || ehSupervisor(usuario) || temFuncao(usuario, 'demandas.ver_todas');
}

// Equipes que aparecem em Demandas da equipe e Dashboards: as em que atende e as que supervisiona, em ordem alfabética.
// { id, nome, atende, supervisiona, outra }. comAtendimento: false = sem as em que atende (Dashboards sem a função
// Dashboards). todas: lista de equipes (as que recebem chamados) para quem vê todas: entram como outra = true.
function equipesDoPainel(usuario, { comAtendimento = true, todas = null } = {}) {
  const mapa = new Map();
  if (comAtendimento) for (const e of usuario.equipes || []) mapa.set(e.id, { id: e.id, nome: e.nome, atende: true, supervisiona: false, outra: false });
  for (const e of usuario.supervisiona || []) {
    const x = mapa.get(e.id) || { id: e.id, nome: e.nome, atende: false, supervisiona: false, outra: false };
    x.supervisiona = true;
    mapa.set(e.id, x);
  }
  for (const e of todas || []) if (!mapa.has(e.id)) mapa.set(e.id, { id: e.id, nome: e.nome, atende: false, supervisiona: false, outra: true });
  return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

// Recorte das telas Demandas da equipe e Dashboards (listarDemandas/metricas): atende = demandas recebidas pelas equipes
// (as em que atende e, para quem vê todas, as outras); supervisiona = recebidas OU abertas por integrantes delas.
// equipeId (filtro da tela) restringe a uma equipe.
function escopoPainel(equipes, equipeId = null) {
  const lista = equipeId ? equipes.filter((e) => e.id === equipeId) : equipes;
  return { atende: lista.filter((e) => e.atende || e.outra).map((e) => e.id), supervisiona: lista.filter((e) => e.supervisiona).map((e) => e.id) };
}

// Transferência (Novo andamento > Transferência): quem atende a demanda, supervisiona a equipe que a recebeu ou
// acompanha a demanda com a função "Transferir demandas"
function podeTransferir(usuario, demanda) {
  if (!demanda) return false;
  return podeAtender(usuario, demanda) || (ehSupervisor(usuario) && usuario.supervisiona_ids.includes(demanda.equipe_id))
    || (temFuncao(usuario, 'demandas.acomp_transferir') && podeAcompanhar(usuario, demanda));
}

// Quem acompanha (Ver todas as demandas ou supervisor) e tem a função "Editar dados das demandas": edita título e
// descrição, altera o solicitante e exclui. Não atende (triagem, andamento, Voalle continuam com podeAtender).
function editaDados(usuario, demanda) {
  return !!demanda && temFuncao(usuario, 'demandas.acomp_editar') && podeAcompanhar(usuario, demanda);
}

// Supervisão: o usuário supervisiona a equipe que recebeu a demanda OU a equipe de quem pediu (solicitante_equipe_id)
function supervisiona(usuario, demanda) {
  if (!demanda || !ehSupervisor(usuario)) return false;
  const ids = usuario.supervisiona_ids;
  return ids.includes(demanda.equipe_id) || (demanda.solicitante_equipe_id != null && ids.includes(demanda.solicitante_equipe_id));
}

// Vê (e registra) os eventos internos (apontamentos): a equipe da demanda e os supervisores DELA, ou quem acompanha
// com a função "Ver e registrar apontamentos internos". O supervisor só da equipe de quem pediu não vê.
function veInternos(usuario, demanda) {
  if (!demanda) return false;
  return podeAtender(usuario, demanda) || (ehSupervisor(usuario) && usuario.supervisiona_ids.includes(demanda.equipe_id))
    || (podeAcompanhar(usuario, demanda) && temFuncao(usuario, 'demandas.apontamentos'));
}

// CPF: só dígitos e com dígitos verificadores válidos
function cpfValido(valor) {
  const c = String(valor || '').replace(/\D/g, '');
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (n) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(c[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}

function fmtCpf(valor) {
  const c = String(valor || '').replace(/\D/g, '');
  return c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : (valor || '');
}

// 'AAAA-MM-DD' -> 'DD/MM/AAAA'
function fmtData(valor) {
  if (!valor) return '';
  if (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    const [a, m, d] = valor.split('-');
    return `${d}/${m}/${a}`;
  }
  return new Date(valor).toLocaleDateString('pt-BR', { timeZone: TZ });
}

function fmtDataHora(valor) {
  if (!valor) return '';
  return new Date(valor).toLocaleString('pt-BR', {
    timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

// Data de hoje no fuso de São Paulo, em 'AAAA-MM-DD'
function hoje() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}

// Triagem feita = primeira triagem salva, com categoria e prazo. Sem ela, a demanda não pode ser concluída nem enviada à Voalle.
function triagemFeita(demanda) {
  return !!(demanda.triada_em && demanda.categoria_id && demanda.prazo);
}

function prazoVencido(demanda) {
  return !!demanda.prazo && !demanda.encerrada && demanda.prazo < hoje();
}

// Prioridade = peso definido na triagem (1 a 5). A cor sempre vem junto com o nome (nunca só a cor).
const PRIORIDADES = {
  5: { nome: 'Urgente', classe: 'p5' },
  4: { nome: 'Alta', classe: 'p4' },
  3: { nome: 'Média', classe: 'p3' },
  2: { nome: 'Baixa', classe: 'p2' },
  1: { nome: 'Muito baixa', classe: 'p1' },
};
function prioridade(peso) {
  return PRIORIDADES[peso] || { nome: 'Sem prioridade', classe: 'p0' };
}

// Kanban: grupo da demanda em cada ordenação automática. Os cards só trocam de lugar dentro do mesmo grupo.
const GRUPOS_KANBAN = {
  prazo: (d) => (d.prazo ? String(d.prazo).slice(0, 10) : 'sem'),
  prioridade: (d) => prioridade(d.peso).classe,
  recentes: (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(d.criada_em)),
};
// Grupo e posição nele (null = nunca arrastada, ou mudou de grupo depois)
function grupoKanban(ordem, d) {
  const grupo = GRUPOS_KANBAN[ordem](d);
  const salvo = (d.kanban_grupos || {})[ordem];
  return { grupo, posicao: salvo && salvo.g === grupo ? salvo.p : null };
}

// Dias de antecedência do aviso de prazo (PRAZO_AVISO_DIAS, padrão 2)
function diasAvisoPrazo() {
  const n = Number.parseInt(process.env.PRAZO_AVISO_DIAS, 10);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 30) : 2;
}

// Dias entre hoje e o prazo (negativo = vencido); null sem prazo
function diasParaPrazo(demanda) {
  if (!demanda || !demanda.prazo) return null;
  const p = String(demanda.prazo).slice(0, 10);
  return Math.round((Date.parse(p + 'T00:00:00Z') - Date.parse(hoje() + 'T00:00:00Z')) / 86400000);
}

// Situação do prazo de uma demanda aberta: 'vencido' | 'hoje' | 'proximo' | 'ok' | null
function situacaoPrazo(demanda) {
  if (!demanda || demanda.encerrada) return null;
  const dias = diasParaPrazo(demanda);
  if (dias === null) return null;
  if (dias < 0) return 'vencido';
  if (dias === 0) return 'hoje';
  return dias <= diasAvisoPrazo() ? 'proximo' : 'ok';
}

function inteiro(valor) {
  const n = Number.parseInt(valor, 10);
  return Number.isFinite(n) ? n : null;
}

function texto(valor) {
  return typeof valor === 'string' ? valor.trim() : '';
}

// Funções do sistema, em grupos (subáreas). Quem libera é o PERFIL DE ACESSO (Administração > Perfis de acesso):
// cada perfil tem uma lista de funções, e cada usuário recebe um perfil. Meus chamados, Notificações e Minha conta
// são de todos. Para criar uma função nova: acrescente aqui, proteja as rotas com exigirFuncao('chave')
// (src/middleware/auth.js) e mostre o item do menu só com temFuncao(usuario, 'chave').
// requer: só vale junto com outra função (ex.: Dashboards precisa de Atender demandas).
const GRUPOS_FUNCOES = [
  { chave: 'atendimento', rotulo: 'Atendimento', icone: 'inbox', funcoes: [
    { chave: 'chamados', rotulo: 'Abrir chamados', icone: 'add_comment', descricao: 'Tela Meus chamados: abrir chamados para as equipes (e registrar atendimentos) e acompanhar os próprios. Desmarcado, Meus chamados some do menu.' },
    { chave: 'atendimento', rotulo: 'Atender demandas da equipe', icone: 'support_agent', descricao: 'Lista, Kanban, triagem, andamentos e Voalle. O usuário precisa estar em uma equipe que recebe chamados.' },
    { chave: 'dashboards', rotulo: 'Dashboards', icone: 'monitoring', descricao: 'Gráficos e indicadores da equipe.', requer: 'atendimento' },
    { chave: 'demandas.editar', rotulo: 'Editar título e descrição', icone: 'edit_note', descricao: 'Enquanto a demanda não foi para a Voalle.', requer: 'atendimento' },
    { chave: 'demandas.excluir', rotulo: 'Excluir demandas e cuidar da lixeira', icone: 'delete', descricao: 'Excluir, restaurar e apagar de vez as demandas da equipe.', requer: 'atendimento' },
  ] },
  // Acompanhamento: ver as demandas de TODAS as equipes (exceção à separação entre equipes), sem atender.
  // (Supervisão não é função: o supervisor é escolhido em cada equipe, em Administração > Equipes.)
  { chave: 'acompanhamento', rotulo: 'Acompanhamento', icone: 'travel_explore', funcoes: [
    { chave: 'demandas.ver_todas', rotulo: 'Ver todas as demandas', icone: 'visibility', descricao: 'Em Demandas da equipe, vê as demandas de todas as equipes (filtro Equipe) e comenta nelas. Não faz triagem, andamentos nem envio à Voalle.' },
    { chave: 'demandas.apontamentos', rotulo: 'Ver e registrar apontamentos internos', icone: 'sticky_note_2', descricao: 'Nas demandas de todas as equipes. Desmarcado, só a equipe que atende (e os supervisores dela) veem os apontamentos.', requer: 'demandas.ver_todas' },
    { chave: 'demandas.acomp_editar', rotulo: 'Editar dados das demandas', icone: 'edit_document', descricao: 'Nas demandas que acompanha (Ver todas as demandas ou como supervisor): editar título e descrição (antes de ir para a Voalle), alterar o solicitante e excluir.' },
    { chave: 'demandas.acomp_transferir', rotulo: 'Transferir demandas', icone: 'move_up', descricao: 'Nas demandas que acompanha, a opção Transferência do andamento: enviar a demanda para outra equipe ou para uma pessoa que atende nela.' },
    { chave: 'dashboards.todas', rotulo: 'Dashboards de todas as equipes', icone: 'monitoring', descricao: 'No menu Dashboards, os mesmos gráficos e indicadores juntando todas as equipes, com filtro por equipe e por atendente.', requer: 'demandas.ver_todas' },
  ] },
  { chave: 'ferramentas', rotulo: 'Ferramentas', icone: 'construction', funcoes: [
    { chave: 'organizacao', rotulo: 'Organização pessoal', icone: 'dashboard_customize', descricao: 'Quadro pessoal de tarefas, privado de cada um. Marcar alguém num cartão mostra só aquele cartão à pessoa.' },
    { chave: 'agenda', rotulo: 'Agenda', icone: 'calendar_month', descricao: 'Compromissos com avisos na tela; pode convidar outras pessoas que também têm a Agenda.' },
    { chave: 'formularios', rotulo: 'Formulários', icone: 'assignment', descricao: 'Criar formulários com link público, ver as respostas e o resumo.' },
    { chave: 'apresentacoes', rotulo: 'Apresentações', icone: 'co_present', descricao: 'Gerar apresentações em PowerPoint com as demandas que a pessoa vê em Demandas da equipe e importar modelos.' },
  ] },
  { chave: 'admin', rotulo: 'Administração', icone: 'admin_panel_settings', funcoes: [
    { chave: 'admin.usuarios', rotulo: 'Usuários', icone: 'person', descricao: 'Cadastrar, editar, desativar e excluir usuários.' },
    { chave: 'admin.perfis', rotulo: 'Perfis de acesso', icone: 'badge', descricao: 'Criar perfis e escolher as funções de cada um.' },
    { chave: 'admin.equipes', rotulo: 'Equipes', icone: 'groups', descricao: 'Equipes da empresa, quais recebem chamados, os supervisores e a configuração da Voalle de cada uma.' },
    { chave: 'admin.categorias', rotulo: 'Categorias', icone: 'category', descricao: 'Categorias, subcategorias e itens das demandas.' },
    { chave: 'admin.andamentos', rotulo: 'Tipos de andamento', icone: 'timeline', descricao: 'Status das demandas.' },
    { chave: 'admin.servidor', rotulo: 'Servidor', icone: 'dns', descricao: 'Saúde do servidor; recebe os alertas por e-mail.' },
    { chave: 'admin.backup', rotulo: 'Backup', icone: 'backup', descricao: 'Baixar e restaurar o backup completo.' },
    { chave: 'admin.manutencao', rotulo: 'Manutenção', icone: 'build', descricao: 'Recebe o lembrete de manutenção e configura o intervalo.' },
  ] },
];
const FUNCOES = {};
GRUPOS_FUNCOES.forEach((g) => g.funcoes.forEach((f) => { FUNCOES[f.chave] = { ...f, grupo: g.chave }; }));
function temFuncao(usuario, chave) {
  return !!usuario && Array.isArray(usuario.funcoes) && usuario.funcoes.includes(chave);
}
// Mantém só as funções do catálogo, sem repetir, e tira as que dependem de outra que não veio
// requer: uma chave ou uma lista (basta UMA delas estar marcada)
function requisitos(chave) {
  const r = FUNCOES[chave] && FUNCOES[chave].requer;
  return r ? [].concat(r) : [];
}
function requisitoOk(chave, set) {
  const r = requisitos(chave);
  return !r.length || r.some((x) => set.has(x));
}
function normalizarFuncoes(lista) {
  const set = new Set([].concat(lista || []).filter((f) => Object.prototype.hasOwnProperty.call(FUNCOES, f)));
  return Object.keys(FUNCOES).filter((f) => set.has(f) && requisitoOk(f, set));
}
// Áreas da Administração (caminho /admin/<area>) e a função de cada uma, na ordem do menu
const AREAS_ADMIN = [
  ['usuarios', 'admin.usuarios'], ['perfis', 'admin.perfis'], ['equipes', 'admin.equipes'],
  ['categorias', 'admin.categorias'], ['andamentos', 'admin.andamentos'], ['servidor', 'admin.servidor'],
  ['backup', 'admin.backup'], ['manutencao', 'admin.manutencao'],
];
// Primeira área da Administração que o usuário pode abrir (null = nenhuma)
function areaAdminInicial(usuario) {
  const a = AREAS_ADMIN.find(([, f]) => temFuncao(usuario, f));
  return a ? `/admin/${a[0]}` : null;
}
// Primeira tela depois de entrar (endereço "/"): a da equipe, Meus chamados ou a primeira tela liberada pelo perfil
function telaInicial(usuario) {
  if (vePainel(usuario)) return '/painel';
  if (temFuncao(usuario, 'chamados')) return '/demandas/minhas';
  if (temFuncao(usuario, 'organizacao')) return '/organizacao';
  if (temFuncao(usuario, 'agenda')) return '/agenda';
  if (temFuncao(usuario, 'formularios')) return '/formularios';
  return areaAdminInicial(usuario) || '/notificacoes';
}

// Coluna antiga usuarios.perfil (solicitante/atendente/admin): continua preenchida a partir das funções do perfil
// de acesso, só para compatibilidade (backups antigos, registros da lixeira). Nenhuma permissão usa essa coluna.
function perfilLegado(funcoes) {
  if ((funcoes || []).some((f) => f.startsWith('admin.'))) return 'admin';
  return (funcoes || []).includes('atendimento') ? 'atendente' : 'solicitante';
}
// Trecho SQL: o usuário (tabela/alias informado) tem a função pelo perfil de acesso. A chave vem sempre do código.
function sqlTemFuncao(chave, alias = 'usuarios') {
  if (!FUNCOES[chave]) throw new Error(`Função desconhecida: ${chave}`);
  return `EXISTS (SELECT 1 FROM perfis_acesso pa WHERE pa.id = ${alias}.perfil_id AND '${chave}' = ANY (pa.funcoes))`;
}

// Versão do sistema (package.json), mostrada no rodapé do menu lateral
const VERSAO_SISTEMA = require('../package.json').version;

module.exports = {
  VERSAO_SISTEMA, GRUPOS_FUNCOES, FUNCOES, temFuncao, normalizarFuncoes, AREAS_ADMIN, areaAdminInicial, telaInicial, perfilLegado, sqlTemFuncao, PERFIS, ROTULOS_EVENTO, STATUS_INTEGRACAO, PRIORIDADES, prioridade, GRUPOS_KANBAN, grupoKanban, diasAvisoPrazo, diasParaPrazo, situacaoPrazo,
  ehEquipe, podeAtender, sqlMembroEquipe, podeAcompanhar, ehSupervisor, vePainel, equipesDoPainel, escopoPainel, podeTransferir, editaDados, supervisiona, veInternos, requisitos, cpfValido, fmtCpf, fmtData, fmtDataHora, hoje, prazoVencido, triagemFeita, inteiro, texto,
};
