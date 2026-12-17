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

// Usuário de atendimento (atendente/admin) com equipe definida
function ehEquipe(usuario) {
  return !!usuario && (usuario.perfil === 'atendente' || usuario.perfil === 'admin') && !!usuario.equipe_id;
}

// Pode atender a demanda: precisa ser da MESMA equipe da demanda
// (o admin da equipe Sistemas não vê as demandas do Marketing, e vice-versa)
function podeAtender(usuario, demanda) {
  return ehEquipe(usuario) && !!demanda && usuario.equipe_id === demanda.equipe_id;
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

// Funções liberadas por usuário (Administração > Usuários). Para criar uma nova: acrescente aqui e proteja
// as rotas com exigirFuncao('chave') (src/middleware/auth.js). Quem não tem a função não vê o item no menu.
const FUNCOES = {
  formularios: { rotulo: 'Formulários', icone: 'assignment', descricao: 'Criar formulários com link público, ver as respostas e o resumo' },
};
function temFuncao(usuario, chave) {
  return !!usuario && Array.isArray(usuario.funcoes) && usuario.funcoes.includes(chave);
}

// Versão do sistema (package.json), mostrada no rodapé do menu lateral
const VERSAO_SISTEMA = require('../package.json').version;

module.exports = {
  VERSAO_SISTEMA, FUNCOES, temFuncao, PERFIS, ROTULOS_EVENTO, STATUS_INTEGRACAO, PRIORIDADES, prioridade, diasAvisoPrazo, diasParaPrazo, situacaoPrazo,
  ehEquipe, podeAtender, cpfValido, fmtCpf, fmtData, fmtDataHora, hoje, prazoVencido, triagemFeita, inteiro, texto,
};
