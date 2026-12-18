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

// Itens por página das listas (Demandas da equipe e Meus chamados): { listas: { painel: 50, minhas: 30 } }
const POR_PAGINA = [5, 10, 20, 25, 50, 100];
const POR_PAGINA_PADRAO = POR_PAGINA[0]; // o menor
const TELAS_LISTA = ['painel', 'minhas'];

// Itens por página da tela: o escolhido agora (?por_pagina=, e fica guardado) ou o guardado, ou 5, o menor (valor guardado fora da lista, como o 30 antigo, volta ao padrão)
async function porPagina(usuarioId, tela, pedido) {
  if (!TELAS_LISTA.includes(tela)) throw new Error('Tela de lista desconhecida: ' + tela);
  const { rows } = await db.query("SELECT preferencias->'listas'->>$2 AS n FROM usuarios WHERE id = $1", [usuarioId, tela]);
  const guardado = parseInt(rows[0] && rows[0].n, 10);
  const pedidoN = parseInt(pedido, 10);
  if (POR_PAGINA.includes(pedidoN)) {
    if (pedidoN !== guardado) {
      await db.query(
        `UPDATE usuarios SET preferencias = jsonb_set(jsonb_set(COALESCE(preferencias, '{}'::jsonb), '{listas}',
                COALESCE(preferencias->'listas', '{}'::jsonb)), ARRAY['listas', $2::text], to_jsonb($3::int)) WHERE id = $1`,
        [usuarioId, tela, pedidoN]
      );
    }
    return pedidoN;
  }
  return POR_PAGINA.includes(guardado) ? guardado : POR_PAGINA_PADRAO;
}

module.exports = { kanban, gravarKanban, porPagina, COLUNAS, ORDENS, POR_PAGINA, POR_PAGINA_PADRAO };
