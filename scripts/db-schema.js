// Cria/atualiza as tabelas a partir de db/schema.sql
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/db');

(async () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  await pool.query(sql);
  console.log('Esquema aplicado com sucesso.');
  await pool.end();
})().catch((err) => {
  console.error('Erro ao aplicar o esquema:', err.message);
  process.exit(1);
});
