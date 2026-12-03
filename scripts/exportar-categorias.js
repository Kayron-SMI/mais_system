// Gera a planilha (CSV para Excel) das categorias, para preencher os códigos de matriz e tipo da Voalle.
// Uso (Docker): docker compose exec -T app node scripts/exportar-categorias.js > docs/categorias-voalle.csv
// Uso (local):  node scripts/exportar-categorias.js > docs/categorias-voalle.csv
// Depois de preenchida, importe com scripts/importar-matrizes.js.
require('dotenv').config();
const { pool } = require('../src/db');

const SEP = ';';
const cel = (v) => {
  const s = v == null ? '' : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

(async () => {
  const { rows } = await pool.query(
    `SELECT c.id, c.nome, c.categoria_pai_id, c.voalle_matriz_codigo, c.voalle_tipo_codigo, c.ativo, e.nome AS equipe
       FROM categorias c LEFT JOIN equipes e ON e.id = c.equipe_id
      WHERE c.ativo
      ORDER BY c.id`
  );
  const porId = new Map(rows.map((r) => [r.id, r]));
  const filhos = (id) => rows.filter((r) => r.categoria_pai_id === id).sort((a, b) => a.id - b.id);

  const linhas = [];
  const visitar = (c, nivel, caminho) => {
    const nomes = [...caminho, c.nome];
    linhas.push([
      c.id,
      c.equipe || 'Todas',
      ['', 'Categoria', 'Subcategoria', 'Item'][nivel],
      nomes[0] || '', nomes[1] || '', nomes[2] || '',
      nomes.join(' › '),
      c.voalle_matriz_codigo || '',
      c.voalle_tipo_codigo || '',
    ]);
    if (nivel < 3) filhos(c.id).forEach((f) => visitar(f, nivel + 1, nomes));
  };
  rows.filter((r) => !r.categoria_pai_id || !porId.has(r.categoria_pai_id)).forEach((c) => visitar(c, 1, []));

  const cabecalho = ['ID (não alterar)', 'Equipe', 'Nível', 'Categoria', 'Subcategoria', 'Item', 'Caminho completo',
    'Código da matriz Voalle', 'Código do tipo Voalle (opcional)'];
  // BOM UTF-8 + "sep=;" para o Excel abrir com acentos e colunas certas
  process.stdout.write('﻿' + [cabecalho, ...linhas].map((l) => l.map(cel).join(SEP)).join('\r\n') + '\r\n');
  await pool.end();
})().catch((err) => {
  console.error('Erro ao exportar:', err.message);
  process.exit(1);
});
