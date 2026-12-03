// Roda o sistema localmente SEM instalar PostgreSQL: sobe um PostgreSQL embutido
// (dados em ./.pgdata), aplica o esquema, carrega os cadastros e inicia o servidor.
// Uso: npm run local   (Ctrl+C para parar tudo)
// Apenas para desenvolvimento/testes. Em produção use um PostgreSQL de verdade.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const RAIZ = path.join(__dirname, '..');
const PASTA_DADOS = path.join(RAIZ, '.pgdata');

(async () => {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const url = new URL(process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:54329/mi_pedidos');
  const banco = url.pathname.replace(/^\//, '');

  const pg = new EmbeddedPostgres({
    databaseDir: PASTA_DADOS,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    port: Number(url.port) || 5432,
    persistent: true,
    onLog: () => {},
  });

  const primeiraVez = !fs.existsSync(path.join(PASTA_DADOS, 'PG_VERSION'));
  if (primeiraVez) {
    console.log('Criando o banco local em .pgdata (só na primeira vez)...');
    await pg.initialise();
  }
  await pg.start();
  if (primeiraVez) await pg.createDatabase(banco);

  const parar = async () => {
    console.log('\nParando o PostgreSQL local...');
    try { await pg.stop(); } catch { /* já parado */ }
    process.exit(0);
  };
  process.on('SIGINT', parar);
  process.on('SIGTERM', parar);

  execSync('node scripts/db-schema.js', { cwd: RAIZ, stdio: 'inherit' });
  execSync('node scripts/db-seed.js', { cwd: RAIZ, stdio: 'inherit' });

  require('../src/server');
})().catch((err) => {
  console.error('Erro ao iniciar o ambiente local:', err.message);
  process.exit(1);
});
