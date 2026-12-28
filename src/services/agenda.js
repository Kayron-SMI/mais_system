// Agenda: compromissos do dono e dos convidados (só eles veem; nem o admin vê os dos outros). O dono edita e exclui; o
// convidado vê na própria agenda, recebe os mesmos avisos e pode sair. Não tem ligação com demandas nem com a Voalle.
// Datas: a tela usa sempre a hora de São Paulo; no banco, TIMESTAMPTZ. fim é exclusivo (dia inteiro: 00:00 a 00:00).
const db = require('../db');
const { sqlTemFuncao, inteiro, texto, fmtData, hoje } = require('../helpers');

const TZ = 'America/Sao_Paulo';
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;
const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
// Antecedência dos avisos (minutos): a pessoa marca quantos quiser
const AVISOS = [[0, 'Na hora'], [5, '5 minutos antes'], [15, '15 minutos antes'], [30, '30 minutos antes'], [60, '1 hora antes'],
  [120, '2 horas antes'], [1440, '1 dia antes'], [2880, '2 dias antes'], [10080, '1 semana antes']];
const LIMITES = { titulo: 200, local: 200, descricao: 5000, convidados: 100 };

const LOCAL = (col) => `to_char((${col}) AT TIME ZONE '${TZ}', 'YYYY-MM-DD"T"HH24:MI')`;
const PARTICIPA = '(e.dono_id = $1 OR EXISTS (SELECT 1 FROM agenda_convidados c WHERE c.evento_id = e.id AND c.usuario_id = $1))';
const SELECT = `
  SELECT e.id, e.dono_id, u.nome AS dono_nome, e.titulo, e.descricao, e.local, e.dia_inteiro, ${LOCAL('e.inicio')} AS inicio,
         -- Último minuto que ainda é do compromisso: os dias em que ele aparece vão até aqui
         ${LOCAL('e.fim')} AS fim, ${LOCAL("e.fim - interval '1 minute'")} AS ultimo, e.fim <= now() AS passou,
         COALESCE((SELECT json_agg(json_build_object('id', p.id, 'nome', p.nome) ORDER BY p.nome) FROM agenda_convidados c
                     JOIN usuarios p ON p.id = c.usuario_id WHERE c.evento_id = e.id), '[]') AS convidados,
         COALESCE((SELECT array_agg(a.minutos ORDER BY a.minutos) FROM agenda_avisos a WHERE a.evento_id = e.id), '{}') AS avisos
    FROM agenda_eventos e JOIN usuarios u ON u.id = e.dono_id`;

const dataValida = (s) => DATA_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const somarDias = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// Semanas (domingo a sábado) do mês do dia informado: { mes: 'AAAA-MM', dias: ['AAAA-MM-DD'...], anterior, proximo }
function grade(dia) {
  const primeiro = `${dia.slice(0, 7)}-01`;
  const [a, m] = dia.split('-').map(Number);
  const proximo = new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 10);
  const anterior = new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 10);
  const inicio = somarDias(primeiro, -new Date(`${primeiro}T00:00:00Z`).getUTCDay());
  const dias = [];
  for (let d = inicio; d < proximo || dias.length % 7; d = somarDias(d, 1)) dias.push(d);
  return { mes: dia.slice(0, 7), dias, anterior, proximo };
}

// Compromissos que tocam os dias de..ate (inclusive)
async function entre(usuarioId, de, ate) {
  const { rows } = await db.query(
    `${SELECT} WHERE ${PARTICIPA} AND e.inicio < (($3::date + 1)::timestamp AT TIME ZONE '${TZ}') AND e.fim > ($2::date::timestamp AT TIME ZONE '${TZ}')
      ORDER BY e.dia_inteiro DESC, e.inicio, e.id`, [usuarioId, de, ate]
  );
  return rows;
}
async function proximos(usuarioId, limite = 5) {
  const { rows } = await db.query(`${SELECT} WHERE ${PARTICIPA} AND e.fim > now() ORDER BY e.inicio, e.id LIMIT $2`, [usuarioId, limite]);
  return rows;
}
async function buscar(usuarioId, id) {
  if (!id) return null;
  return (await db.query(`${SELECT} WHERE e.id = $2 AND ${PARTICIPA}`, [usuarioId, id])).rows[0] || null;
}

// Quem pode ser convidado: usuários ativos com a função Agenda (precisam ver o compromisso na agenda deles)
async function convidaveis(usuarioId) {
  const { rows } = await db.query(
    `SELECT u.id, u.nome, e.nome AS equipe FROM usuarios u LEFT JOIN equipes e ON e.id = u.equipe_id
      WHERE u.ativo AND u.excluido_em IS NULL AND u.id <> $1 AND ${sqlTemFuncao('agenda', 'u')} ORDER BY u.nome`, [usuarioId]
  );
  return rows;
}

// Dados do formulário -> { erro } ou { dados }
function validar(body) {
  const d = { titulo: texto(body.titulo), local: texto(body.local), descricao: texto(body.descricao), dia_inteiro: body.dia_inteiro === 'on' };
  if (!d.titulo) return { erro: 'Informe o título do compromisso.' };
  for (const [campo, nome] of [['titulo', 'O título'], ['local', 'O local'], ['descricao', 'A descrição']]) {
    if (d[campo].length > LIMITES[campo]) return { erro: `${nome} pode ter até ${LIMITES[campo]} caracteres.` };
  }
  const de = texto(body.data_inicio);
  const ate = texto(body.data_fim) || de;
  if (!dataValida(de) || !dataValida(ate)) return { erro: 'Informe a data do compromisso.' };
  if (d.dia_inteiro) {
    if (ate < de) return { erro: 'O fim não pode ser antes do início.' };
    d.inicio = `${de}T00:00`;
    d.fim = `${somarDias(ate, 1)}T00:00`;
  } else {
    const [h1, h2] = [texto(body.hora_inicio), texto(body.hora_fim)];
    if (!HORA_RE.test(h1) || !HORA_RE.test(h2)) return { erro: 'Informe a hora de início e de fim.' };
    d.inicio = `${de}T${h1}`;
    d.fim = `${ate}T${h2}`;
    if (d.fim <= d.inicio) return { erro: 'O fim precisa ser depois do início.' };
  }
  if (Date.parse(`${d.fim}Z`) - Date.parse(`${d.inicio}Z`) > 366 * 86400000) return { erro: 'O compromisso pode durar até 1 ano.' };
  const marcados = [].concat(body.avisos || []).map(Number);
  d.avisos = AVISOS.map(([m]) => m).filter((m) => marcados.includes(m));
  d.convidados = [...new Set([].concat(body.convidados || []).map(inteiro).filter(Boolean))];
  if (d.convidados.length > LIMITES.convidados) return { erro: `Convide até ${LIMITES.convidados} pessoas.` };
  return { dados: d };
}

// "28/12/2026, 14:00 às 15:00", "28/12/2026 (dia inteiro)", "28/12/2026 a 30/12/2026 (dia inteiro)"
function quando(e) {
  const [d1, h1] = e.inicio.split('T');
  const [d2] = e.ultimo.split('T');
  if (e.dia_inteiro) return `${fmtData(d1)}${d2 !== d1 ? ` a ${fmtData(d2)}` : ''} (dia inteiro)`;
  const [df, hf] = e.fim.split('T');
  return df === d1 || d2 === d1 ? `${fmtData(d1)}, ${h1} às ${hf}` : `${fmtData(d1)} ${h1} a ${fmtData(df)} ${hf}`;
}

async function notificar(client, ids, titulo, detalhe, link) {
  for (const id of ids) {
    await client.query("INSERT INTO notificacoes (usuario_id, tipo, titulo, texto, link) VALUES ($1, 'agenda', $2, $3, $4)", [id, titulo, detalhe, link]);
  }
}

// Convidados e avisos do compromisso; devolve os convidados que entraram e os que saíram
async function gravarLigados(client, id, usuario, d) {
  // Só entra quem pode ser convidado; quem já estava continua (ex.: perdeu a função depois)
  const { rows: ok } = await client.query(
    `SELECT u.id FROM usuarios u WHERE u.id = ANY ($1) AND u.id <> $2 AND ((u.ativo AND u.excluido_em IS NULL AND ${sqlTemFuncao('agenda', 'u')})
        OR EXISTS (SELECT 1 FROM agenda_convidados c WHERE c.evento_id = $3 AND c.usuario_id = u.id))`, [d.convidados, usuario.id, id]
  );
  const ids = ok.map((r) => r.id);
  const sairam = (await client.query('DELETE FROM agenda_convidados WHERE evento_id = $1 AND NOT usuario_id = ANY ($2) RETURNING usuario_id', [id, ids])).rows;
  const entraram = (await client.query('INSERT INTO agenda_convidados SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING RETURNING usuario_id', [id, ids])).rows;
  await client.query('DELETE FROM agenda_avisos WHERE evento_id = $1', [id]);
  await client.query('INSERT INTO agenda_avisos SELECT $1, unnest($2::int[])', [id, d.avisos]);
  // Quem acabou de marcar já sabe do compromisso: os avisos cuja hora já passou não aparecem para quem salvou
  await marcarVistos(client, id, usuario.id);
  return { entraram: entraram.map((r) => r.usuario_id), sairam: sairam.map((r) => r.usuario_id) };
}

async function marcarVistos(ex, id, usuarioId) {
  await ex.query(
    `INSERT INTO agenda_vistos (evento_id, usuario_id, minutos, inicio)
     SELECT e.id, $2, a.minutos, e.inicio FROM agenda_eventos e JOIN agenda_avisos a ON a.evento_id = e.id
      WHERE e.id = $1 AND e.inicio - make_interval(mins => a.minutos) <= now() ON CONFLICT DO NOTHING`, [id, usuarioId]
  );
}

const SQL_HORA = (n) => `($${n}::timestamp AT TIME ZONE '${TZ}')`;

async function criar(usuario, body) {
  const { erro, dados: d } = validar(body);
  if (erro) return { erro };
  const id = await db.transacao(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO agenda_eventos (dono_id, titulo, descricao, local, dia_inteiro, inicio, fim)
       VALUES ($1, $2, $3, $4, $5, ${SQL_HORA(6)}, ${SQL_HORA(7)}) RETURNING id`,
      [usuario.id, d.titulo, d.descricao || null, d.local || null, d.dia_inteiro, d.inicio, d.fim]
    );
    const { entraram } = await gravarLigados(client, rows[0].id, usuario, d);
    await notificar(client, entraram, `${usuario.nome} convidou você: ${d.titulo}`, resumo(d), `/agenda?evento=${rows[0].id}`);
    return rows[0].id;
  });
  return { id, dia: d.inicio.slice(0, 10) };
}
const resumo = (d) => `${quando({ ...d, ultimo: ultimoMinuto(d.fim) })}${d.local ? ` · ${d.local}` : ''}`;
const ultimoMinuto = (fim) => new Date(Date.parse(`${fim}:00Z`) - 60000).toISOString().slice(0, 16);

// Só o dono altera. { erro } | { naoEncontrado } | { id, dia }
async function editar(usuario, id, body) {
  const antes = await buscar(usuario.id, id);
  if (!antes || antes.dono_id !== usuario.id) return { naoEncontrado: true };
  const { erro, dados: d } = validar(body);
  if (erro) return { erro };
  await db.transacao(async (client) => {
    await client.query(
      `UPDATE agenda_eventos SET titulo = $2, descricao = $3, local = $4, dia_inteiro = $5, inicio = ${SQL_HORA(6)}, fim = ${SQL_HORA(7)}, atualizado_em = now() WHERE id = $1`,
      [id, d.titulo, d.descricao || null, d.local || null, d.dia_inteiro, d.inicio, d.fim]
    );
    const { entraram, sairam } = await gravarLigados(client, id, usuario, d);
    await notificar(client, entraram, `${usuario.nome} convidou você: ${d.titulo}`, resumo(d), `/agenda?evento=${id}`);
    await notificar(client, sairam, `${usuario.nome} tirou você do compromisso: ${d.titulo}`, resumo(d), null);
    if (antes.inicio !== d.inicio || antes.fim !== d.fim || (antes.local || '') !== d.local) {
      const ficaram = antes.convidados.map((c) => c.id).filter((c) => !sairam.includes(c));
      await notificar(client, ficaram, `Compromisso alterado: ${d.titulo}`, `Agora: ${resumo(d)}`, `/agenda?evento=${id}`);
    }
  });
  return { id, dia: d.inicio.slice(0, 10) };
}

// O dono exclui (os convidados são avisados, se ainda não passou). Devolve o compromisso ou null
async function excluir(usuario, id) {
  const e = await buscar(usuario.id, id);
  if (!e || e.dono_id !== usuario.id) return null;
  await db.transacao(async (client) => {
    await client.query('DELETE FROM agenda_eventos WHERE id = $1', [id]);
    await client.query("UPDATE notificacoes SET link = NULL WHERE tipo = 'agenda' AND link = $1", [`/agenda?evento=${id}`]);
    if (!e.passou) await notificar(client, e.convidados.map((c) => c.id), `${usuario.nome} cancelou o compromisso: ${e.titulo}`, quando(e), null);
  });
  return e;
}

// O convidado sai do compromisso; o dono é avisado
async function sair(usuario, id) {
  const e = await buscar(usuario.id, id);
  if (!e || e.dono_id === usuario.id) return null;
  await db.transacao(async (client) => {
    await client.query('DELETE FROM agenda_convidados WHERE evento_id = $1 AND usuario_id = $2', [id, usuario.id]);
    if (!e.passou) await notificar(client, [e.dono_id], `${usuario.nome} saiu do compromisso: ${e.titulo}`, quando(e), `/agenda?evento=${id}`);
  });
  return e;
}

// ---------- Avisos de tela (src/services/avisos.js) ----------

function falta(minutos) {
  if (minutos < 0) return 'Já começou.';
  if (minutos < 1) return 'Começa agora.';
  if (minutos < 60) return `Começa em ${minutos} minuto${minutos > 1 ? 's' : ''}.`;
  const h = Math.round(minutos / 60);
  return `Começa em ${h} hora${h > 1 ? 's' : ''}.`;
}
// Dias pela data (não por 24 h): "amanhã" é o dia seguinte, a qualquer hora
function quandoComeca(e, minutos) {
  const dias = Math.round((Date.parse(e.inicio.slice(0, 10)) - Date.parse(hoje())) / 86400000);
  if (dias > 1) return `Começa em ${dias} dias.`;
  if (dias === 1 && (e.dia_inteiro || minutos >= 360)) return e.dia_inteiro ? 'É amanhã.' : `Começa amanhã, às ${e.inicio.slice(11)}.`;
  if (e.dia_inteiro) return dias === 0 ? 'É hoje.' : 'Já começou.';
  return falta(minutos);
}

// Compromissos com aviso na hora de aparecer, ainda não confirmado e que não terminaram. Vários avisos vencidos do mesmo
// compromisso (ex.: 1 dia e 15 minutos, para quem entrou agora) viram um só.
async function pendentes(usuario) {
  if (!Array.isArray(usuario.funcoes) || !usuario.funcoes.includes('agenda')) return [];
  const { rows } = await db.query(
    `SELECT x.*, ceil(extract(epoch FROM (e2.inicio - now())) / 60)::int AS minutos
       FROM (${SELECT} WHERE ${PARTICIPA} AND e.fim > now()
               AND EXISTS (SELECT 1 FROM agenda_avisos a WHERE a.evento_id = e.id AND e.inicio - make_interval(mins => a.minutos) <= now()
                 AND NOT EXISTS (SELECT 1 FROM agenda_vistos v WHERE v.evento_id = e.id AND v.usuario_id = $1 AND v.minutos = a.minutos AND v.inicio = e.inicio))) x
       JOIN agenda_eventos e2 ON e2.id = x.id ORDER BY e2.inicio, x.id LIMIT 20`, [usuario.id]
  );
  return rows.map((e) => ({
    chave: `agenda-${e.id}`, icone: 'event', titulo: quandoComeca(e, e.minutos).replace(/\.$/, ''), mensagem: e.titulo,
    detalhe: `${quando(e)}${e.local ? ` · ${e.local}` : ''}`,
    rodape: e.dono_id === usuario.id ? 'Compromisso da sua agenda.' : `Convite de ${e.dono_nome}.`,
    link: `/agenda?evento=${e.id}`, linkRotulo: 'Abrir na agenda', desativa: false,
  }));
}
async function visto(usuarioId, id) {
  if (await buscar(usuarioId, id)) await marcarVistos(db, id, usuarioId);
}

module.exports = { AVISOS, LIMITES, grade, dataValida, entre, proximos, buscar, convidaveis, validar, quando, criar, editar, excluir, sair, pendentes, visto };
