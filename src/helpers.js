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

// Usuário de atendimento (função Atender demandas) com equipe definida
function ehEquipe(usuario) {
  return temFuncao(usuario, 'atendimento') && !!usuario.equipe_id;
}

// Pode atender a demanda: precisa ser da MESMA equipe da demanda
// (o admin da equipe Sistemas não vê as demandas do Marketing, e vice-versa)
function podeAtender(usuario, demanda) {
  return ehEquipe(usuario) && !!demanda && usuario.equipe_id === demanda.equipe_id;
}

// Acompanha a demanda sem ser da equipe: função "Ver todas as demandas" (vê e comenta em qualquer equipe)
function podeAcompanhar(usuario, demanda) {
  return !!demanda && temFuncao(usuario, 'demandas.ver_todas');
}

// Vê (e registra) os eventos internos (apontamentos): a equipe da demanda, ou quem acompanha com a função
// "Ver e registrar apontamentos internos"
function veInternos(usuario, demanda) {
  return podeAtender(usuario, demanda) || (podeAcompanhar(usuario, demanda) && temFuncao(usuario, 'demandas.apontamentos'));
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
    { chave: 'atendimento', rotulo: 'Atender demandas da equipe', icone: 'support_agent', descricao: 'Lista, Kanban, triagem, andamentos e Voalle. O usuário precisa ter uma equipe.' },
    { chave: 'dashboards', rotulo: 'Dashboards', icone: 'monitoring', descricao: 'Gráficos e indicadores da equipe.', requer: 'atendimento' },
    { chave: 'demandas.editar', rotulo: 'Editar título e descrição', icone: 'edit_note', descricao: 'Enquanto a demanda não foi para a Voalle.', requer: 'atendimento' },
    { chave: 'demandas.excluir', rotulo: 'Excluir demandas e cuidar da lixeira', icone: 'delete', descricao: 'Excluir, restaurar e apagar de vez as demandas da equipe.', requer: 'atendimento' },
  ] },
  // Acompanhamento: ver as demandas de TODAS as equipes (exceção à separação entre equipes), sem atender
  { chave: 'acompanhamento', rotulo: 'Acompanhamento', icone: 'travel_explore', funcoes: [
    { chave: 'demandas.ver_todas', rotulo: 'Ver todas as demandas', icone: 'visibility', descricao: 'Vê as demandas de todas as equipes (tela Todas as demandas) e comenta nelas. Não faz triagem, andamentos nem envio à Voalle.' },
    { chave: 'demandas.apontamentos', rotulo: 'Ver e registrar apontamentos internos', icone: 'sticky_note_2', descricao: 'Nas demandas de todas as equipes. Desmarcado, só a equipe que atende vê os apontamentos.', requer: 'demandas.ver_todas' },
    { chave: 'dashboards.todas', rotulo: 'Dashboards de todas as equipes', icone: 'monitoring', descricao: 'Os mesmos gráficos e indicadores dos Dashboards, juntando todas as equipes, com filtro por equipe e por atendente.', requer: 'demandas.ver_todas' },
  ] },
  { chave: 'ferramentas', rotulo: 'Ferramentas', icone: 'construction', funcoes: [
    { chave: 'organizacao', rotulo: 'Organização pessoal', icone: 'dashboard_customize', descricao: 'Quadro pessoal de tarefas (privado de cada um).' },
    { chave: 'formularios', rotulo: 'Formulários', icone: 'assignment', descricao: 'Criar formulários com link público, ver as respostas e o resumo.' },
  ] },
  { chave: 'admin', rotulo: 'Administração', icone: 'admin_panel_settings', funcoes: [
    { chave: 'admin.usuarios', rotulo: 'Usuários', icone: 'person', descricao: 'Cadastrar, editar, desativar e excluir usuários.' },
    { chave: 'admin.perfis', rotulo: 'Perfis de acesso', icone: 'badge', descricao: 'Criar perfis e escolher as funções de cada um.' },
    { chave: 'admin.equipes', rotulo: 'Equipes', icone: 'groups', descricao: 'Equipes que atendem e a configuração da Voalle de cada uma.' },
    { chave: 'admin.setores', rotulo: 'Setores', icone: 'apartment', descricao: 'Setores da empresa.' },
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
function normalizarFuncoes(lista) {
  const set = new Set([].concat(lista || []).filter((f) => Object.prototype.hasOwnProperty.call(FUNCOES, f)));
  return Object.keys(FUNCOES).filter((f) => set.has(f) && (!FUNCOES[f].requer || set.has(FUNCOES[f].requer)));
}
// Áreas da Administração (caminho /admin/<area>) e a função de cada uma, na ordem do menu
const AREAS_ADMIN = [
  ['usuarios', 'admin.usuarios'], ['perfis', 'admin.perfis'], ['equipes', 'admin.equipes'], ['setores', 'admin.setores'],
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
  if (ehEquipe(usuario)) return '/painel';
  if (temFuncao(usuario, 'chamados')) return '/demandas/minhas';
  if (temFuncao(usuario, 'demandas.ver_todas')) return '/demandas/todas';
  if (temFuncao(usuario, 'organizacao')) return '/organizacao';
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
  VERSAO_SISTEMA, GRUPOS_FUNCOES, FUNCOES, temFuncao, normalizarFuncoes, AREAS_ADMIN, areaAdminInicial, telaInicial, perfilLegado, sqlTemFuncao, PERFIS, ROTULOS_EVENTO, STATUS_INTEGRACAO, PRIORIDADES, prioridade, diasAvisoPrazo, diasParaPrazo, situacaoPrazo,
  ehEquipe, podeAtender, podeAcompanhar, veInternos, cpfValido, fmtCpf, fmtData, fmtDataHora, hoje, prazoVencido, triagemFeita, inteiro, texto,
};
