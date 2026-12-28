// Avisos de prazo: notifica (sino + e-mail) quando o prazo de uma demanda aberta está chegando,
// vence hoje ou venceu. Roda sozinho a cada 30 minutos (src/server.js).
// Cada aviso sai UMA vez por demanda, tipo e prazo (tabela avisos_prazo): se o prazo mudar, avisa de novo.
const db = require('../db');
const email = require('./email');
const { buscarDemanda } = require('./demandas');
const organizacao = require('./organizacao');
const { fmtData, hoje, diasAvisoPrazo, diasParaPrazo, sqlTemFuncao, sqlMembroEquipe } = require('../helpers');

// Vencidos há mais de 7 dias não geram aviso (evita uma enxurrada ao ligar o recurso)
const DIAS_VENCIDO_MAX = 7;

function tituloAviso(tipo, d) {
  const n = `#${d.id}`;
  if (tipo === 'prazo_vencido') return `Prazo de ${n} venceu em ${fmtData(d.prazo)}`;
  if (tipo === 'prazo_hoje') return `Prazo de ${n} vence hoje`;
  const dias = diasParaPrazo(d);
  return `Prazo de ${n} vence ${dias === 1 ? 'amanhã' : `em ${dias} dias`} (${fmtData(d.prazo)})`;
}

// Responsável (se ativo); sem responsável, os membros da equipe da demanda
async function destinatarios(ex, d) {
  if (d.responsavel_id) {
    const { rows } = await ex.query('SELECT id, email FROM usuarios WHERE id = $1 AND ativo', [d.responsavel_id]);
    if (rows.length) return rows;
  }
  const { rows } = await ex.query(
    `SELECT id, email FROM usuarios WHERE ativo AND ${sqlTemFuncao('atendimento')} AND ${sqlMembroEquipe('$1')}`, [d.equipe_id]
  );
  return rows;
}

async function verificarPrazos() {
  const dataHoje = hoje();
  const { rows } = await db.query(
    `SELECT id, prazo FROM demandas
      WHERE NOT encerrada AND excluida_em IS NULL AND prazo IS NOT NULL
        AND prazo <= $1::date + $2::int AND prazo >= $1::date - $3::int`,
    [dataHoje, diasAvisoPrazo(), DIAS_VENCIDO_MAX]
  );
  let enviados = 0;
  for (const { id, prazo } of rows) {
    const p = String(prazo).slice(0, 10);
    const tipo = p < dataHoje ? 'prazo_vencido' : p === dataHoje ? 'prazo_hoje' : 'prazo_proximo';
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      const novo = await client.query(
        'INSERT INTO avisos_prazo (demanda_id, tipo, prazo) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING demanda_id',
        [id, tipo, p]
      );
      if (!novo.rowCount) { await client.query('ROLLBACK'); continue; }
      const d = await buscarDemanda(id, client);
      const titulo = tituloAviso(tipo, d);
      const pessoas = await destinatarios(client, d);
      for (const u of pessoas) {
        await client.query(
          'INSERT INTO notificacoes (usuario_id, demanda_id, tipo, titulo, texto) VALUES ($1, $2, $3, $4, $5)',
          [u.id, d.id, tipo, titulo, d.titulo]
        );
      }
      await client.query('COMMIT');
      enviados += 1;
      email.avisoPrazo(d, titulo, pessoas.map((u) => u.email)).catch(console.error);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error(`Aviso de prazo da demanda #${id}:`, err.message);
    } finally {
      client.release();
    }
  }
  return enviados;
}

let timer = null;
function iniciarAvisosPrazo({ intervaloMs = 30 * 60 * 1000, atrasoInicialMs = 15000 } = {}) {
  if (timer) return;
  const rodar = () => verificarPrazos()
    .then((n) => { if (n) console.log(`Avisos de prazo: ${n} demanda(s) notificada(s).`); })
    .catch((err) => console.error('Avisos de prazo:', err.message))
    .then(() => organizacao.avisarEntregas()) // cartões compartilhados da Organização pessoal
    .catch((err) => console.error('Avisos de entrega (Organização pessoal):', err.message));
  setTimeout(rodar, atrasoInicialMs).unref();
  timer = setInterval(rodar, intervaloMs);
  timer.unref();
}

module.exports = { verificarPrazos, iniciarAvisosPrazo, tituloAviso };
