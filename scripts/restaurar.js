// Restaura um backup (.zip) gerado pelo sistema: substitui o banco e as imagens anexadas.
// Antes, guarda uma cópia do estado atual na pasta "backups" (volume do Docker).
// Uso no servidor:
//   docker compose cp ./backup.zip app:/tmp/backup.zip
//   docker compose exec app node scripts/restaurar.js /tmp/backup.zip            (só confere)
//   docker compose exec app node scripts/restaurar.js /tmp/backup.zip --confirmar (restaura)
require('dotenv').config({ quiet: true });
const { pool } = require('../src/db');
const backup = require('../src/services/backup');

(async () => {
  const [arquivo, opcao] = process.argv.slice(2);
  if (!arquivo) throw new Error('informe o caminho do .zip. Ex.: node scripts/restaurar.js /tmp/backup.zip --confirmar');
  if (opcao !== '--confirmar') {
    const m = await backup.conferir(arquivo);
    console.log(`Backup válido: versão ${m.versao}, gerado em ${m.criado_em}, ${m.demandas} demanda(s), ${m.usuarios} usuário(s), ${m.anexos} imagem(ns).`);
    console.log('Nada foi alterado. Para restaurar (substitui TODOS os dados atuais), rode de novo com --confirmar no final.');
  } else {
    const r = await backup.restaurar(arquivo);
    console.log(`Restaurado: ${r.manifesto.demandas} demanda(s), ${r.manifesto.usuarios} usuário(s), ${r.manifesto.anexos} imagem(ns).`);
    console.log(`Cópia do estado anterior: backups/${r.copia}`);
  }
  await pool.end();
})().catch((err) => {
  console.error('Erro:', err.message);
  process.exit(1);
});
