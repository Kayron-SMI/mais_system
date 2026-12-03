const { Pool, types } = require('pg');

// Colunas DATE voltam como texto 'AAAA-MM-DD' (evita deslocamento de fuso horário)
types.setTypeParser(1082, (v) => v);
// BIGINT (ex.: IDs da Voalle) volta como número, não como texto (os IDs cabem com folga em um Number)
types.setTypeParser(20, (v) => (v === null ? null : Number(v)));

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

function query(text, params) {
  return pool.query(text, params);
}

// Executa fn(client) dentro de uma transação
async function transacao(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, transacao };
