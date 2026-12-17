// Saúde do servidor: mede disco, memória, banco e anexos; guarda uma medição por dia (saude_medicoes);
// calcula o crescimento e a previsão de quando o disco chega no limite; avisa os administradores
// (sino + e-mail) ANTES de faltar espaço ou memória. Roda sozinho a cada hora (src/server.js).
// Cada alerta sai uma vez a cada 24 h por tipo e nível (tabela alertas_servidor); se piorar (atenção → crítico), avisa na hora.
const fs = require('fs');
const os = require('os');
const path = require('path');
const db = require('../db');
const { sqlTemFuncao } = require('../helpers');
const email = require('./email');

const GB = 1024 ** 3;
const pastaAnexos = () => process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads');
const num = (v, padrao) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : padrao; };

function limites() {
  const discoAtencao = Math.min(num(process.env.ALERTA_DISCO_PCT, 80), 99);
  return {
    discoAtencao,
    discoCritico: Math.max(Math.min(num(process.env.ALERTA_DISCO_CRITICO_PCT, 90), 99), discoAtencao),
    memoria: Math.min(num(process.env.ALERTA_MEMORIA_PCT, 90), 99),
    previsaoDias: num(process.env.ALERTA_PREVISAO_DIAS, 60),
  };
}

// Memória disponível de verdade (Linux: MemAvailable, que conta o cache liberável); fora do Linux, os.freemem()
function memoriaLivre() {
  try {
    const m = fs.readFileSync('/proc/meminfo', 'utf8').match(/^MemAvailable:\s+(\d+) kB/m);
    if (m) return Number(m[1]) * 1024;
  } catch (e) { /* não é Linux */ }
  return os.freemem();
}

// Mede agora. O disco medido é o da pasta de anexos (no Docker, o volume fica no disco da máquina/VM)
async function medir() {
  const pasta = pastaAnexos();
  fs.mkdirSync(pasta, { recursive: true });
  const s = await fs.promises.statfs(pasta);
  const discoTotal = s.blocks * s.bsize;
  const discoLivre = s.bavail * s.bsize;
  const [{ rows: b }, { rows: a }] = await Promise.all([
    db.query('SELECT pg_database_size(current_database())::bigint AS n'),
    db.query('SELECT COALESCE(sum(tamanho), 0)::bigint AS n, count(*)::int AS qtd FROM anexos'),
  ]);
  const memTotal = os.totalmem();
  const memLivre = memoriaLivre();
  return {
    medidoEm: new Date(),
    discoTotal, discoLivre, discoUsado: discoTotal - discoLivre,
    discoPct: discoTotal ? Math.round(((discoTotal - discoLivre) / discoTotal) * 1000) / 10 : 0,
    bancoBytes: Number(b[0].n), anexosBytes: Number(a[0].n), anexosQtd: a[0].qtd,
    memTotal, memLivre,
    memPct: memTotal ? Math.round(((memTotal - memLivre) / memTotal) * 1000) / 10 : 0,
    cpus: os.cpus().length, carga: os.loadavg()[0],
  };
}

// Uma linha por dia (a última medição do dia vale)
async function salvarDia(m) {
  await db.query(
    `INSERT INTO saude_medicoes (dia, disco_total, disco_livre, banco_bytes, anexos_bytes, mem_total, mem_livre, medido_em)
     VALUES ((now() AT TIME ZONE 'America/Sao_Paulo')::date, $1, $2, $3, $4, $5, $6, now())
     ON CONFLICT (dia) DO UPDATE SET disco_total = $1, disco_livre = $2, banco_bytes = $3, anexos_bytes = $4,
       mem_total = $5, mem_livre = $6, medido_em = now()`,
    [m.discoTotal, m.discoLivre, m.bancoBytes, m.anexosBytes, m.memTotal, m.memLivre]
  );
}

// Crescimento pelos últimos 30 dias (precisa de 7 dias de medições). Bytes por mês e dias até o limite crítico.
async function crescimento(m, lim = limites()) {
  const { rows } = await db.query(
    `SELECT dia, disco_total, disco_livre, banco_bytes, anexos_bytes FROM saude_medicoes
      WHERE dia >= (now() AT TIME ZONE 'America/Sao_Paulo')::date - 30 ORDER BY dia`
  );
  if (rows.length < 2) return { dias: rows.length, suficiente: false };
  const ini = rows[0];
  const fim = rows[rows.length - 1];
  const dias = Math.max(1, Math.round((new Date(fim.dia) - new Date(ini.dia)) / 864e5));
  const porDia = (campoFim, campoIni) => (Number(campoFim) - Number(campoIni)) / dias;
  const discoDia = porDia(Number(fim.disco_total) - Number(fim.disco_livre), Number(ini.disco_total) - Number(ini.disco_livre));
  const r = {
    dias, suficiente: dias >= 7,
    discoMes: discoDia * 30,
    bancoMes: porDia(fim.banco_bytes, ini.banco_bytes) * 30,
    anexosMes: porDia(fim.anexos_bytes, ini.anexos_bytes) * 30,
    diasAteCritico: null,
  };
  if (discoDia > 0) {
    const limiteBytes = m.discoTotal * (lim.discoCritico / 100);
    r.diasAteCritico = Math.max(0, Math.floor((limiteBytes - m.discoUsado) / discoDia));
  }
  return r;
}

const fmtGB = (b) => `${(b / GB).toFixed(b >= 10 * GB ? 0 : 1).replace('.', ',')} GB`;

// Situações que pedem alerta: [{ tipo, nivel: 'atencao' | 'critico', titulo, texto }]
let memAltaAnterior = false; // memória: só alerta se ficar alta em duas medições seguidas (um build sozinho não conta)
function avaliar(m, cresc, lim = limites()) {
  const alertas = [];
  if (m.discoPct >= lim.discoCritico) {
    alertas.push({ tipo: 'servidor_disco', nivel: 'critico', titulo: `Disco do servidor CRÍTICO: ${m.discoPct.toLocaleString('pt-BR')}% usado`,
      texto: `Restam ${fmtGB(m.discoLivre)} de ${fmtGB(m.discoTotal)}. Aumente o disco da VM ou libere espaço agora: sem espaço, o sistema e o banco param.` });
  } else if (m.discoPct >= lim.discoAtencao) {
    alertas.push({ tipo: 'servidor_disco', nivel: 'atencao', titulo: `Disco do servidor em ${m.discoPct.toLocaleString('pt-BR')}%`,
      texto: `Restam ${fmtGB(m.discoLivre)} de ${fmtGB(m.discoTotal)} (limite de atenção: ${lim.discoAtencao}%). Planeje aumentar o disco da VM.` });
  }
  if (cresc.suficiente && cresc.diasAteCritico !== null && cresc.diasAteCritico <= lim.previsaoDias && m.discoPct < lim.discoCritico) {
    alertas.push({ tipo: 'servidor_previsao', nivel: 'atencao', titulo: `Disco do servidor chega a ${lim.discoCritico}% em cerca de ${cresc.diasAteCritico} dia(s)`,
      texto: `No ritmo atual (+${fmtGB(Math.max(0, cresc.discoMes))} por mês), o disco atinge o limite crítico em ~${cresc.diasAteCritico} dia(s). Planeje aumentar o disco da VM.` });
  }
  const memAlta = m.memPct >= lim.memoria;
  if (memAlta && memAltaAnterior) {
    alertas.push({ tipo: 'servidor_memoria', nivel: 'atencao', titulo: `Memória do servidor em ${m.memPct.toLocaleString('pt-BR')}%`,
      texto: `Livre: ${fmtGB(m.memLivre)} de ${fmtGB(m.memTotal)} (limite: ${lim.memoria}%), em duas medições seguidas. Considere aumentar a memória da VM.` });
  }
  memAltaAnterior = memAlta;
  return alertas;
}

async function admins(ex = db) {
  const { rows } = await ex.query(
    `SELECT id, email FROM usuarios WHERE ativo AND ${sqlTemFuncao('admin.servidor')} AND excluido_em IS NULL`
  );
  return rows;
}

// Grava e envia o alerta, se o mesmo tipo e nível não saiu nas últimas 24 h
async function alertar(a) {
  const client = await db.pool.connect();
  let pessoas = [];
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE alertas_servidor IN SHARE ROW EXCLUSIVE MODE');
    const { rowCount } = await client.query(
      "SELECT 1 FROM alertas_servidor WHERE tipo = $1 AND nivel = $2 AND criado_em > now() - interval '24 hours'", [a.tipo, a.nivel]
    );
    if (rowCount) { await client.query('ROLLBACK'); return false; }
    await client.query('INSERT INTO alertas_servidor (tipo, nivel, titulo, texto) VALUES ($1, $2, $3, $4)', [a.tipo, a.nivel, a.titulo, a.texto]);
    pessoas = await admins(client);
    for (const u of pessoas) {
      await client.query('INSERT INTO notificacoes (usuario_id, tipo, titulo, texto) VALUES ($1, $2, $3, $4)', [u.id, a.tipo, a.titulo, a.texto]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  email.alertaServidor(a, pessoas.map((u) => u.email)).catch(console.error);
  return true;
}

// Uma rodada completa: mede, guarda, avalia e alerta. Devolve o que foi visto (usado também pela tela)
async function verificar() {
  const lim = limites();
  const m = await medir();
  await salvarDia(m);
  const cresc = await crescimento(m, lim);
  const alertas = avaliar(m, cresc, lim);
  let enviados = 0;
  for (const a of alertas) if (await alertar(a)) enviados += 1;
  return { m, cresc, alertas, enviados, lim };
}

async function ultimosAlertas(limite = 20) {
  const { rows } = await db.query('SELECT * FROM alertas_servidor ORDER BY criado_em DESC LIMIT $1', [limite]);
  return rows;
}

let timer = null;
function iniciarMonitorServidor({ intervaloMs = 60 * 60 * 1000, atrasoInicialMs = 30000 } = {}) {
  if (timer) return;
  const rodar = () => verificar()
    .then((r) => { if (r.enviados) console.log(`Saúde do servidor: ${r.enviados} alerta(s) enviado(s) aos administradores.`); })
    .catch((err) => console.error('Saúde do servidor:', err.message));
  setTimeout(rodar, atrasoInicialMs).unref();
  timer = setInterval(rodar, intervaloMs);
  timer.unref();
}

module.exports = { medir, crescimento, avaliar, verificar, ultimosAlertas, limites, iniciarMonitorServidor, fmtGB };
