// Lembretes de uma demanda: a pessoa escolhe a mensagem e o tempo, e o aviso aparece num modal no meio da tela.
// São pessoais (toda consulta filtra por usuario_id) e só valem com a demanda aberta e fora da lixeira.
// Não são ações sobre a demanda: não geram evento no histórico, notificação, e-mail nem relato na Voalle.
const db = require('../db');
const { buscarDemanda } = require('./demandas');
const { podeAtender, podeAcompanhar, inteiro, texto } = require('../helpers');

const UNIDADES = { minutos: { um: 'minuto', varios: 'minutos', max: 1440 }, horas: { um: 'hora', varios: 'horas', max: 720 }, dias: { um: 'dia', varios: 'dias', max: 365 } };
const MAX_MENSAGEM = 300;
const MAX_POR_DEMANDA = 20;

// Quem trabalha com a demanda: a equipe que atende e quem acompanha (não quem pediu)
function podeLembrar(usuario, demanda) {
  return podeAtender(usuario, demanda) || podeAcompanhar(usuario, demanda);
}

function descreverTempo(l) {
  const u = UNIDADES[l.unidade];
  const tempo = `${l.intervalo} ${l.intervalo === 1 ? u.um : u.varios}`;
  return l.repetir ? `A cada ${tempo}` : `Uma vez, ${tempo} depois de criado`;
}

// { erro } ou { dados }
function validar(body) {
  const mensagem = texto(body.mensagem);
  const intervalo = /^\d{1,5}$/.test(texto(body.intervalo)) ? inteiro(body.intervalo) : null;
  const unidade = Object.prototype.hasOwnProperty.call(UNIDADES, body.unidade) ? body.unidade : null;
  if (!mensagem) return { erro: 'Escreva a mensagem do lembrete.' };
  if (mensagem.length > MAX_MENSAGEM) return { erro: `A mensagem do lembrete pode ter até ${MAX_MENSAGEM} caracteres.` };
  if (!unidade || !intervalo || intervalo < 1 || intervalo > UNIDADES[unidade].max) {
    return { erro: `Informe o tempo do lembrete${unidade ? ` (de 1 a ${UNIDADES[unidade].max} ${unidade})` : ''}.` };
  }
  return { dados: { mensagem, intervalo, unidade, repetir: body.repetir === 'on' } };
}

const SQL_INTERVALO = `make_interval(days => CASE WHEN unidade = 'dias' THEN intervalo ELSE 0 END,
  hours => CASE WHEN unidade = 'horas' THEN intervalo ELSE 0 END, mins => CASE WHEN unidade = 'minutos' THEN intervalo ELSE 0 END)`;

async function listar(usuarioId, demandaId) {
  const { rows } = await db.query(
    'SELECT * FROM demanda_lembretes WHERE usuario_id = $1 AND demanda_id = $2 ORDER BY ativo DESC, proximo_em, id', [usuarioId, demandaId]
  );
  return rows.map((l) => ({ ...l, tempo: descreverTempo(l) }));
}

async function criar(usuarioId, demandaId, body) {
  const { erro, dados } = validar(body);
  if (erro) return { erro };
  const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM demanda_lembretes WHERE usuario_id = $1 AND demanda_id = $2', [usuarioId, demandaId]);
  if (n >= MAX_POR_DEMANDA) return { erro: `Você já tem ${n} lembretes nesta demanda. Exclua algum para criar outro.` };
  const { rows: [l] } = await db.query(
    `INSERT INTO demanda_lembretes (demanda_id, usuario_id, mensagem, intervalo, unidade, repetir, proximo_em)
     SELECT $1, $2, $3, intervalo, unidade, $6, now() + ${SQL_INTERVALO} FROM (SELECT $4::int AS intervalo, $5::text AS unidade) t
     RETURNING *`,
    [demandaId, usuarioId, dados.mensagem, dados.intervalo, dados.unidade, dados.repetir]
  );
  return { lembrete: l };
}

// Desativa, ou ativa de novo contando o tempo a partir de agora. Devolve o lembrete ou null.
async function alternar(usuarioId, demandaId, id) {
  const { rows } = await db.query(
    `UPDATE demanda_lembretes SET ativo = NOT ativo, proximo_em = CASE WHEN ativo THEN proximo_em ELSE now() + ${SQL_INTERVALO} END
      WHERE id = $1 AND usuario_id = $2 AND demanda_id = $3 RETURNING *`, [id, usuarioId, demandaId]
  );
  return rows[0] || null;
}

async function excluir(usuarioId, demandaId, id) {
  return (await db.query('DELETE FROM demanda_lembretes WHERE id = $1 AND usuario_id = $2 AND demanda_id = $3', [id, usuarioId, demandaId])).rowCount > 0;
}

// Lembretes na hora de aparecer, no formato dos avisos de tela (src/services/avisos.js).
// Quem perdeu o acesso à demanda (ex.: ela foi transferida) não recebe mais.
async function pendentes(usuario) {
  const { rows } = await db.query(
    `SELECT l.* FROM demanda_lembretes l JOIN demandas d ON d.id = l.demanda_id
      WHERE l.usuario_id = $1 AND l.ativo AND l.proximo_em <= now() AND NOT d.encerrada AND d.excluida_em IS NULL
      ORDER BY l.proximo_em, l.id LIMIT 20`, [usuario.id]
  );
  const avisos = [];
  for (const l of rows) {
    const d = await buscarDemanda(l.demanda_id);
    if (!d || !podeLembrar(usuario, d)) continue;
    avisos.push({
      chave: `lembrete-${l.id}`, icone: 'alarm', titulo: 'Lembrete', mensagem: l.mensagem, detalhe: `Demanda #${d.id} · ${d.titulo}`,
      rodape: l.repetir ? `${descreverTempo(l)}, enquanto a demanda estiver aberta.` : 'Este lembrete aparece só uma vez.',
      link: `/demandas/${d.id}`, linkRotulo: 'Abrir a demanda', desativa: l.repetir,
    });
  }
  return avisos;
}

// "Entendi": o que repete volta a contar o intervalo; o "só uma vez" é desativado.
// Só mexe no que já apareceu (proximo_em no passado): confirmar em duas abas não adianta o próximo.
async function visto(usuarioId, id) {
  await db.query(
    `UPDATE demanda_lembretes SET visto_em = now(), ativo = repetir, proximo_em = CASE WHEN repetir THEN now() + ${SQL_INTERVALO} ELSE proximo_em END
      WHERE id = $1 AND usuario_id = $2 AND ativo AND proximo_em <= now()`, [id, usuarioId]
  );
}

async function desativar(usuarioId, id) {
  await db.query('UPDATE demanda_lembretes SET ativo = FALSE, visto_em = now() WHERE id = $1 AND usuario_id = $2', [id, usuarioId]);
}

module.exports = { UNIDADES, MAX_MENSAGEM, podeLembrar, validar, descreverTempo, listar, criar, alternar, excluir, pendentes, visto, desativar };
