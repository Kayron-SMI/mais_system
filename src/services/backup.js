// Backup completo em um único .zip: banco (pg_dump -Fc), imagens anexadas e manifesto.json.
// Gerar: Administração > Backup ou scripts/backup.js. Restaurar: mesma tela ou scripts/restaurar.js.
// Usa pg_dump, pg_restore, zip e unzip (instalados na imagem Docker).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { pool } = require('../db');
const { DIR: DIR_ANEXOS } = require('./anexos');
const { version: VERSAO } = require('../../package.json');

const SISTEMA = 'Mais System';
const FORMATO = 1;
// Cópias de segurança feitas antes de cada restauração (volume "backups" no Docker)
const PASTA_COPIAS = path.resolve(path.join(__dirname, '..', '..', 'backups'));

let disponivelCache = null;
function ferramentasDisponiveis() {
  if (disponivelCache === null) {
    disponivelCache = ['pg_dump', 'pg_restore', 'zip', 'unzip']
      .every((cmd) => spawnSync(cmd, cmd.startsWith('pg_') ? ['--version'] : ['-v'], { stdio: 'ignore' }).status === 0);
  }
  return disponivelCache;
}

// Conexão para pg_dump/pg_restore por variáveis de ambiente (a senha não aparece na linha de comando)
function ambienteBanco() {
  const u = new URL(process.env.DATABASE_URL);
  return {
    ...process.env,
    PGHOST: u.hostname,
    PGPORT: u.port || '5432',
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.slice(1)),
  };
}

function rodar(cmd, args, opcoes = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'], ...opcoes });
    let erro = '';
    p.stderr.on('data', (d) => { erro += d; });
    p.on('error', reject);
    p.on('close', (codigo) => {
      if (codigo === 0) return resolve();
      reject(new Error(`${cmd} falhou: ${erro.trim().split('\n').slice(-3).join(' ') || `código ${codigo}`}`));
    });
  });
}

function erroValidacao(msg) {
  const err = new Error(msg);
  err.erroValidacao = true;
  return err;
}

function pastaTemporaria() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mais-backup-'));
}

function apagarPasta(dir) {
  const link = path.join(dir, 'anexos');
  try { if (fs.lstatSync(link).isSymbolicLink()) fs.unlinkSync(link); } catch { /* não existe */ }
  fs.rmSync(dir, { recursive: true, force: true });
}

function agora() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
function nomeArquivo(prefixo = 'mais-system-backup') {
  return `${prefixo}-${agora()}.zip`;
}

// Compara versões "1.38.2": negativo se a < b
function compararVersao(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

// Só um backup ou restauração por vez
let ocupado = false;
async function exclusivo(fn) {
  if (ocupado) throw erroValidacao('Já há um backup ou uma restauração em andamento. Aguarde e tente de novo.');
  ocupado = true;
  try { return await fn(); } finally { ocupado = false; }
}

async function gerarSemTrava(destinoZip) {
  const tmp = pastaTemporaria();
  try {
    await rodar('pg_dump', ['-Fc', '-f', path.join(tmp, 'banco.dump')], { env: ambienteBanco() });
    const { rows: [c] } = await pool.query(
      `SELECT (SELECT COUNT(*) FROM demandas)::int AS demandas, (SELECT COUNT(*) FROM usuarios)::int AS usuarios,
              (SELECT COUNT(*) FROM anexos)::int AS anexos`
    );
    const manifesto = { sistema: SISTEMA, formato: FORMATO, versao: VERSAO, criado_em: new Date().toISOString(), ...c };
    fs.writeFileSync(path.join(tmp, 'manifesto.json'), JSON.stringify(manifesto, null, 2));
    // O zip segue o link e guarda as imagens dentro de "anexos/"
    fs.symlinkSync(DIR_ANEXOS, path.join(tmp, 'anexos'), 'dir');
    fs.mkdirSync(path.dirname(destinoZip), { recursive: true });
    fs.rmSync(destinoZip, { force: true });
    await rodar('zip', ['-r', '-q', destinoZip, 'manifesto.json', 'banco.dump', 'anexos'], { cwd: tmp });
    return manifesto;
  } finally {
    apagarPasta(tmp);
  }
}

function gerar(destinoZip) {
  return exclusivo(() => gerarSemTrava(destinoZip));
}

// Abre o zip numa pasta temporária e confere se é um backup deste sistema que pode ser restaurado
async function abrir(zip) {
  const tmp = pastaTemporaria();
  try {
    try {
      await rodar('unzip', ['-q', zip, '-d', tmp]);
    } catch {
      throw erroValidacao('O arquivo não é um .zip válido.');
    }
    let manifesto;
    try {
      manifesto = JSON.parse(fs.readFileSync(path.join(tmp, 'manifesto.json'), 'utf8'));
    } catch {
      throw erroValidacao('Este .zip não é um backup do Mais System (falta o manifesto.json).');
    }
    if (manifesto.sistema !== SISTEMA || manifesto.formato !== FORMATO) {
      throw erroValidacao('Este .zip não é um backup do Mais System, ou é de um formato que esta versão não lê.');
    }
    if (compararVersao(manifesto.versao, VERSAO) > 0) {
      throw erroValidacao(`O backup é da versão ${manifesto.versao}, mais nova que a deste sistema (${VERSAO}). Atualize o sistema antes de restaurar.`);
    }
    const dump = path.join(tmp, 'banco.dump');
    if (!fs.existsSync(dump)) throw erroValidacao('O backup está incompleto: falta o banco.dump.');
    try {
      await rodar('pg_restore', ['-l', dump]);
    } catch {
      throw erroValidacao('O banco dentro do backup está corrompido.');
    }
    return { tmp, manifesto };
  } catch (err) {
    apagarPasta(tmp);
    throw err;
  }
}

async function conferir(zip) {
  const { tmp, manifesto } = await abrir(zip);
  apagarPasta(tmp);
  return manifesto;
}

// Só arquivos comuns, sem subpastas nem links (o zip vem de fora)
function arquivosComuns(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((n) => fs.lstatSync(path.join(dir, n)).isFile());
}

function substituirAnexos(origem) {
  for (const n of arquivosComuns(DIR_ANEXOS)) fs.unlinkSync(path.join(DIR_ANEXOS, n));
  for (const n of arquivosComuns(origem)) fs.copyFileSync(path.join(origem, n), path.join(DIR_ANEXOS, n));
}

// Substitui banco e imagens pelos do backup. Antes, guarda uma cópia do estado atual em PASTA_COPIAS.
// O banco é restaurado numa transação só: se algo falhar, fica como estava.
function restaurar(zip) {
  return exclusivo(async () => {
    const { tmp, manifesto } = await abrir(zip);
    try {
      const copia = nomeArquivo('antes-de-restaurar');
      await gerarSemTrava(path.join(PASTA_COPIAS, copia));
      await rodar('pg_restore', ['--clean', '--if-exists', '--no-owner', '--no-privileges', '--single-transaction',
        '-d', ambienteBanco().PGDATABASE, path.join(tmp, 'banco.dump')], { env: ambienteBanco() })
        .catch((err) => { throw erroValidacao(`O banco não foi restaurado (nada mudou): ${err.message}`); });
      // Backup de versão anterior: completa as tabelas e colunas que a versão atual precisa
      await pool.query(fs.readFileSync(path.join(__dirname, '..', '..', 'db', 'schema.sql'), 'utf8'));
      // Todos entram de novo (as sessões do backup não valem mais)
      await pool.query('DELETE FROM session');
      substituirAnexos(path.join(tmp, 'anexos'));
      console.log(`Backup restaurado: versão ${manifesto.versao} de ${manifesto.criado_em}. Cópia anterior: ${copia}`);
      return { manifesto, copia };
    } finally {
      apagarPasta(tmp);
    }
  });
}

function listarCopias() {
  if (!fs.existsSync(PASTA_COPIAS)) return [];
  return fs.readdirSync(PASTA_COPIAS)
    .filter((n) => n.endsWith('.zip'))
    .map((nome) => {
      const s = fs.statSync(path.join(PASTA_COPIAS, nome));
      return { nome, bytes: s.size, criado_em: s.mtime };
    })
    .sort((a, b) => b.criado_em - a.criado_em);
}

// Caminho de uma cópia pelo nome (nunca sai da pasta das cópias)
function caminhoCopia(nome) {
  const base = path.basename(String(nome || ''));
  if (!/^[\w.-]+\.zip$/.test(base)) return null;
  const p = path.join(PASTA_COPIAS, base);
  return fs.existsSync(p) ? p : null;
}

// Apaga as cópias com mais de N dias
function podarCopias(dias = Number(process.env.BACKUP_DIAS) || 30) {
  const limite = Date.now() - dias * 86400000;
  for (const c of listarCopias()) if (c.criado_em.getTime() < limite) fs.rmSync(path.join(PASTA_COPIAS, c.nome), { force: true });
}

module.exports = {
  ferramentasDisponiveis, gerar, conferir, restaurar, listarCopias, caminhoCopia, podarCopias, nomeArquivo, compararVersao,
  VERSAO,
};
