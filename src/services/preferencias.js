// Preferências de tela de cada usuário (usuarios.preferencias, JSONB), guardadas no servidor:
// valem em qualquer navegador/computador até a própria pessoa mudar ou limpar.
// Kanban: { ordem: { nao_iniciada|andamento|finalizada: 'manual'|'prioridade'|'prazo'|'recentes' }, busca: '', periodo: { abertura_de, ... } }
const db = require('../db');

const COLUNAS = ['nao_iniciada', 'andamento', 'finalizada'];
const ORDENS = ['manual', 'prioridade', 'prazo', 'recentes'];

async function kanban(usuarioId) {
  const { rows } = await db.query("SELECT COALESCE(preferencias->'kanban', '{}'::jsonb) AS k FROM usuarios WHERE id = $1", [usuarioId]);
  const k = (rows[0] && rows[0].k) || {};
  return { ordem: k.ordem || {}, busca: typeof k.busca === 'string' ? k.busca : '', periodo: k.periodo || {} };
}

// Junta (merge) só as chaves informadas: { ordem: { coluna: modo } } e/ou { busca } e/ou { periodo }
async function gravarKanban(usuarioId, parte) {
  const atual = await kanban(usuarioId);
  const novo = { ...atual };
  if (parte.ordem) novo.ordem = { ...atual.ordem, ...parte.ordem };
  if (parte.busca !== undefined) novo.busca = parte.busca;
  if (parte.periodo !== undefined) novo.periodo = parte.periodo;
  await db.query(
    "UPDATE usuarios SET preferencias = jsonb_set(COALESCE(preferencias, '{}'::jsonb), '{kanban}', $2::jsonb) WHERE id = $1",
    [usuarioId, JSON.stringify(novo)]
  );
  return novo;
}

module.exports = { kanban, gravarKanban, COLUNAS, ORDENS };
