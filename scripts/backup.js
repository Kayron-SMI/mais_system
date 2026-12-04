// Gera o backup completo (.zip) e escreve na saída padrão, ou no arquivo informado.
// Uso no servidor:  docker compose exec -T app node scripts/backup.js > backup.zip
// Mensagens vão para a saída de erro, para não misturar com o .zip.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pool } = require('../src/db');
const backup = require('../src/services/backup');

(async () => {
  const destino = process.argv[2];
  const arquivo = destino ? path.resolve(destino) : path.join(os.tmpdir(), backup.nomeArquivo());
  const m = await backup.gerar(arquivo);
  if (!destino) {
    await new Promise((resolve, reject) => {
      const leitura = fs.createReadStream(arquivo);
      leitura.on('error', reject);
      leitura.on('end', () => process.stdout.write('', resolve));
      leitura.pipe(process.stdout, { end: false });
    });
    fs.rmSync(arquivo, { force: true });
  }
  backup.podarCopias();
  console.error(`Backup gerado: versão ${m.versao}, ${m.demandas} demanda(s), ${m.usuarios} usuário(s), ${m.anexos} imagem(ns).`);
  await pool.end();
})().catch((err) => {
  console.error('Erro ao gerar o backup:', err.message);
  process.exit(1);
});
