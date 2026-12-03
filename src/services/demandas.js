// Consultas de demandas e cadastros auxiliares usados em várias telas
const db = require('../db');

const SELECT_DEMANDA = `
  SELECT d.*,
         eq.nome AS equipe_nome,
         -- solicitante_externo: alguém de fora do sistema, informado pelo atendente (o usuário em solicitante_id é quem registrou)
         -- sem_solicitante: ainda não definido (solicitante_id é só quem registrou)
         CASE WHEN d.sem_solicitante THEN 'Sem solicitante' ELSE COALESCE(d.solicitante_externo, s.nome) END AS solicitante_nome,
         s.nome AS solicitante_usuario_nome,
         CASE WHEN d.solicitante_externo IS NULL AND NOT d.sem_solicitante THEN s.email END AS solicitante_email,
         COALESCE(ds.nome, ss.nome) AS solicitante_setor, ab.nome AS aberta_por_nome,
         s.cpf   AS solicitante_cpf, s.voalle_pessoa_id AS solicitante_voalle_pessoa_id,
         r.nome  AS responsavel_nome, r.email AS responsavel_email,
         r.cpf   AS responsavel_cpf, r.voalle_pessoa_id AS responsavel_voalle_pessoa_id,
         c.nome  AS categoria_nome, sc.nome AS subcategoria_nome, it.nome AS item_nome,
         t.nome  AS status_nome, t.encerra AS status_encerra, t.etapa AS status_etapa
    FROM demandas d
    JOIN equipes eq          ON eq.id = d.equipe_id
    JOIN usuarios s          ON s.id  = d.solicitante_id
    LEFT JOIN setores ss     ON ss.id = s.setor_id AND NOT d.sem_solicitante
    LEFT JOIN setores ds     ON ds.id = d.solicitante_setor_id
    LEFT JOIN usuarios ab    ON ab.id = d.aberta_por
    LEFT JOIN usuarios r     ON r.id  = d.responsavel_id
    LEFT JOIN categorias c   ON c.id  = d.categoria_id
    LEFT JOIN categorias sc  ON sc.id = d.subcategoria_id
    LEFT JOIN categorias it  ON it.id = d.item_id
    JOIN tipos_andamento t   ON t.id  = d.status_id`;

// Demandas na lixeira (excluida_em preenchido) ficam invisíveis, exceto quando incluirExcluidas = true (restaurar)
async function buscarDemanda(id, executor = db, { incluirExcluidas = false } = {}) {
  const { rows } = await executor.query(
    `${SELECT_DEMANDA} WHERE d.id = $1 AND ($2::boolean OR d.excluida_em IS NULL)`, [id, incluirExcluidas]
  );
  return rows[0] || null;
}

// Filtros: equipeId (painel da equipe) ou solicitanteId (minhas demandas);
// responsavel ('todos' | 'sem' | id), status ('abertas' | 'encerradas' | 'vencidas' | 'todas' | id), q
async function listarDemandas({ equipeId = null, solicitanteId = null, responsavel = 'todos', status = 'abertas', q = '' } = {}) {
  const where = [];
  const params = [];
  const p = (v) => { params.push(v); return `$${params.length}`; };

  if (!equipeId && !solicitanteId) throw new Error('listarDemandas exige equipeId ou solicitanteId');
  where.push('d.excluida_em IS NULL'); // lixeira não aparece nas listas
  if (equipeId) where.push(`d.equipe_id = ${p(equipeId)}`);
  if (solicitanteId) where.push(`d.solicitante_id = ${p(solicitanteId)} AND NOT d.sem_solicitante`); // sem solicitante não é "minha"

  if (responsavel === 'sem') where.push('d.responsavel_id IS NULL');
  else if (/^\d+$/.test(String(responsavel))) where.push(`d.responsavel_id = ${p(Number(responsavel))}`);

  if (status === 'abertas') where.push('NOT d.encerrada');
  else if (status === 'encerradas') where.push('d.encerrada');
  else if (status === 'vencidas') where.push("NOT d.encerrada AND d.prazo < (now() AT TIME ZONE 'America/Sao_Paulo')::date");
  else if (/^\d+$/.test(String(status))) where.push(`d.status_id = ${p(Number(status))}`);

  if (q) {
    const termo = p(`%${q}%`);
    const conds = [
      `d.titulo ILIKE ${termo}`, `d.descricao ILIKE ${termo}`, `s.nome ILIKE ${termo}`, `COALESCE(d.solicitante_externo, '') ILIKE ${termo}`,
      `COALESCE(d.voalle_protocolo, '') ILIKE ${termo}`,
    ];
    const num = q.replace(/^#/, '');
    if (/^\d+$/.test(num)) conds.push(`d.id = ${p(Number(num))}`);
    where.push(`(${conds.join(' OR ')})`);
  }

  const sql = `${SELECT_DEMANDA}
    WHERE ${where.join(' AND ')}
    ORDER BY d.encerrada, d.prazo NULLS LAST, d.criada_em DESC
    LIMIT 500`;
  const { rows } = await db.query(sql, params);
  return rows;
}

// Kanban: abertas + finalizadas nos últimos DIAS_FINALIZADAS dias, na ordem organizada pelo responsável.
// Coluna: encerrada = finalizadas; senão a etapa do tipo de andamento (nao_iniciada | andamento).
const DIAS_FINALIZADAS = 30;
// Kanban INDIVIDUAL: só as demandas da equipe em que o usuário é o responsável
async function listarKanban(equipeId, usuarioId) {
  if (!equipeId || !usuarioId) throw new Error('listarKanban exige equipeId e usuarioId');
  const params = [equipeId, DIAS_FINALIZADAS, usuarioId];
  const { rows } = await db.query(
    `${SELECT_DEMANDA}
      WHERE d.equipe_id = $1 AND d.excluida_em IS NULL AND d.responsavel_id = $3
        AND (NOT d.encerrada OR d.concluida_em >= now() - make_interval(days => $2::int))
      ORDER BY d.kanban_posicao NULLS LAST, d.prazo NULLS LAST, d.criada_em
      LIMIT 1000`,
    params
  );
  const colunas = { nao_iniciada: [], andamento: [], finalizada: [] };
  for (const d of rows) {
    if (d.encerrada) colunas.finalizada.push(d);
    else if (d.status_etapa === 'nao_iniciada') colunas.nao_iniciada.push(d);
    else colunas.andamento.push(d);
  }
  return colunas;
}

// Grava a ordem de uma coluna do Kanban (só demandas da equipe, fora da lixeira e de que o usuário é o responsável)
async function salvarOrdemKanban(equipeId, usuarioId, ids) {
  const { rowCount } = await db.query(
    `UPDATE demandas d SET kanban_posicao = o.pos
       FROM unnest($2::int[]) WITH ORDINALITY AS o(id, pos)
      WHERE d.id = o.id AND d.equipe_id = $1 AND d.responsavel_id = $3 AND d.excluida_em IS NULL`,
    [equipeId, ids, usuarioId]
  );
  return rowCount;
}

// Membros (atendentes e admins ativos) de uma equipe
async function listarEquipe(equipeId) {
  const { rows } = await db.query(
    `SELECT id, nome, perfil, email FROM usuarios
      WHERE ativo AND perfil IN ('atendente', 'admin') AND equipe_id = $1 ORDER BY nome`,
    [equipeId]
  );
  return rows;
}

async function listarEquipesAtivas() {
  const { rows } = await db.query('SELECT id, nome FROM equipes WHERE ativo ORDER BY nome');
  return rows;
}

async function listarTiposAndamento({ somenteAtivos = true } = {}) {
  const { rows } = await db.query(
    `SELECT * FROM tipos_andamento ${somenteAtivos ? 'WHERE ativo' : ''} ORDER BY ordem, nome`
  );
  return rows;
}

// Categorias ativas da equipe (ou comuns a todas) em árvore de 3 níveis:
// [{ id, nome, subcategorias: [{ id, nome, itens: [...] }] }]
async function arvoreCategorias(equipeId) {
  const { rows } = await db.query(
    'SELECT * FROM categorias WHERE ativo AND (equipe_id IS NULL OR equipe_id = $1) ORDER BY nome',
    [equipeId]
  );
  const pais = rows.filter((c) => !c.categoria_pai_id);
  const filhos = (id) => rows.filter((x) => x.categoria_pai_id === id);
  return pais.map((c) => ({ ...c, subcategorias: filhos(c.id).map((s) => ({ ...s, itens: filhos(s.id) })) }));
}

async function statusInicial(executor = db) {
  const { rows } = await executor.query(
    "SELECT id FROM tipos_andamento WHERE ativo AND NOT encerra ORDER BY (nome = 'Recebida') DESC, ordem LIMIT 1"
  );
  if (!rows[0]) throw new Error('Cadastre ao menos um tipo de andamento que não encerre a demanda.');
  return rows[0].id;
}

module.exports = {
  buscarDemanda, listarDemandas, listarKanban, salvarOrdemKanban, DIAS_FINALIZADAS, listarEquipe, listarEquipesAtivas, listarTiposAndamento, arvoreCategorias, statusInicial,
};
