// Importa os códigos de matriz/tipo da Voalle preenchidos na planilha gerada por exportar-categorias.js.
// Usa a coluna "ID (não alterar)" para achar a categoria; só atualiza as colunas de código.
// Célula vazia = sem código (apaga o que houver). Use --simular para ver o que mudaria sem gravar.
// Uso (Docker):
//   docker compose cp docs/categorias-voalle.csv app:/tmp/categorias-voalle.csv
//   docker compose exec -T app node scripts/importar-matrizes.js /tmp/categorias-voalle.csv --simular
//   docker compose exec -T app node scripts/importar-matrizes.js /tmp/categorias-voalle.csv
require('dotenv').config();
const fs = require('fs');
const { pool } = require('../src/db');

// Lê CSV com ; ou , (o Excel pode salvar de um jeito ou de outro), aspas e BOM
function lerCsv(texto) {
  texto = texto.replace(/^﻿/, '');
  const primeira = texto.split(/\r?\n/)[0];
  const sep = (primeira.match(/;/g) || []).length >= (primeira.match(/,/g) || []).length ? ';' : ',';
  const linhas = [];
  let campo = '';
  let linha = [];
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (aspas) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') aspas = false;
      else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = '';
    } else campo += ch;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.filter((l) => l.some((c) => c.trim() !== ''));
}

(async () => {
  const arquivo = process.argv[2];
  const simular = process.argv.includes('--simular');
  if (!arquivo) throw new Error('Informe o caminho da planilha CSV.');
  const [cab, ...dados] = lerCsv(fs.readFileSync(arquivo, 'utf8'));
  const col = (prefixo) => cab.findIndex((c) => c.trim().toLowerCase().startsWith(prefixo));
  const cId = col('id');
  const cMatriz = col('código da matriz');
  const cTipo = col('código do tipo');
  const cCaminho = col('caminho');
  if (cId < 0 || cMatriz < 0 || cTipo < 0) throw new Error('Cabeçalho inesperado: use a planilha gerada por exportar-categorias.js.');

  const client = await pool.connect();
  let alteradas = 0;
  const avisos = [];
  try {
    await client.query('BEGIN');
    for (const l of dados) {
      const id = Number.parseInt(l[cId], 10);
      if (!Number.isFinite(id)) continue;
      const matriz = (l[cMatriz] || '').trim().slice(0, 60) || null;
      const tipo = (l[cTipo] || '').trim().slice(0, 60) || null;
      const nome = cCaminho >= 0 ? l[cCaminho] : `ID ${id}`;
      if (tipo && !matriz) { avisos.push(`${nome}: tem tipo sem matriz; ignorado (o tipo só vale junto com a matriz).`); continue; }
      const { rows } = await client.query('SELECT voalle_matriz_codigo, voalle_tipo_codigo FROM categorias WHERE id = $1', [id]);
      if (!rows.length) { avisos.push(`${nome}: ID ${id} não existe mais no sistema; ignorado.`); continue; }
      if (rows[0].voalle_matriz_codigo === matriz && rows[0].voalle_tipo_codigo === tipo) continue;
      console.log(`${simular ? '[simulação] ' : ''}${nome}: matriz ${rows[0].voalle_matriz_codigo || '–'} → ${matriz || '–'}; tipo ${rows[0].voalle_tipo_codigo || '–'} → ${tipo || '–'}`);
      await client.query('UPDATE categorias SET voalle_matriz_codigo = $1, voalle_tipo_codigo = $2 WHERE id = $3', [matriz, tipo, id]);
      alteradas++;
    }
    await client.query(simular ? 'ROLLBACK' : 'COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
  avisos.forEach((a) => console.log('AVISO: ' + a));
  console.log(simular ? `Simulação: ${alteradas} categoria(s) seriam alteradas. Nada foi gravado.` : `${alteradas} categoria(s) atualizada(s).`);
})().catch((err) => {
  console.error('Erro ao importar:', err.message);
  process.exit(1);
});
