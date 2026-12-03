const db = require('../db');
const { notificarEvento } = require('./notificacoes');

// Registra um evento no histórico da demanda, atualiza "atualizada_em" e gera as notificações.
// executor: db ou um client de transação.
async function registrarEvento(executor, { demandaId, autorId, tipo, texto = null, dados = null, interno = false, qtdImagens = 0 }) {
  const ex = executor || db;
  const { rows } = await ex.query(
    `INSERT INTO eventos (demanda_id, autor_id, tipo, texto, dados, interno)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [demandaId, autorId, tipo, texto, dados ? JSON.stringify(dados) : null, interno]
  );
  await ex.query('UPDATE demandas SET atualizada_em = now() WHERE id = $1', [demandaId]);
  await notificarEvento(ex, rows[0], { qtdImagens });
  return rows[0];
}

// Histórico da demanda com as imagens de cada evento. Solicitantes não veem eventos internos.
async function listarEventos(demandaId, { incluirInternos }) {
  const { rows } = await db.query(
    `SELECT e.*, u.nome AS autor_nome, u.perfil AS autor_perfil
       FROM eventos e LEFT JOIN usuarios u ON u.id = e.autor_id
      WHERE e.demanda_id = $1 AND ($2::boolean OR e.interno = FALSE)
      ORDER BY e.criado_em, e.id`,
    [demandaId, incluirInternos]
  );
  const { rows: anexos } = await db.query(
    'SELECT id, evento_id, nome_original, legenda FROM anexos WHERE demanda_id = $1 ORDER BY evento_id, ordem, id',
    [demandaId]
  );
  for (const e of rows) e.anexos = anexos.filter((a) => a.evento_id === e.id);
  return rows;
}

module.exports = { registrarEvento, listarEventos };
