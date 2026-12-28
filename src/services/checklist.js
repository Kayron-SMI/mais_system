// Checklist da demanda (opcional): itens com marcação, da equipe que atende. O solicitante não vê.
// Quem vê os eventos internos (veInternos) vê a checklist; só quem atende altera, com a demanda aberta.
// Cada alteração vira um evento INTERNO (sem notificação, e-mail nem relato na Voalle). Alterações seguidas da mesma
// pessoa entram no mesmo evento, para não encher o histórico.
const db = require('../db');
const { registrarEvento } = require('./eventos');
const voalleFluxo = require('./voalle-fluxo');
const { inteiro, texto } = require('../helpers');

const LIMITES = { item: 500, itens: 100 };
const MINUTOS_JUNTAR = 10;

async function listar(demandaId, executor = db) {
  const { rows } = await executor.query(
    `SELECT i.id, i.texto, i.feito, i.feito_em, u.nome AS feito_por_nome FROM demanda_checklist i LEFT JOIN usuarios u ON u.id = i.feito_por
      WHERE i.demanda_id = $1 ORDER BY i.posicao, i.id`, [demandaId]
  );
  return rows;
}

async function registrar(client, demandaId, autorId, linha) {
  const { rows: [ultimo] } = await client.query(
    `SELECT id, tipo, autor_id, length(texto) AS tamanho, criado_em > now() - make_interval(mins => $2) AS recente
       FROM eventos WHERE demanda_id = $1 ORDER BY criado_em DESC, id DESC LIMIT 1`, [demandaId, MINUTOS_JUNTAR]
  );
  if (ultimo && ultimo.tipo === 'checklist' && ultimo.autor_id === autorId && ultimo.recente && ultimo.tamanho < 3000) {
    await client.query("UPDATE eventos SET texto = texto || E'\\n' || $2 WHERE id = $1", [ultimo.id, linha]);
    await client.query('UPDATE demandas SET atualizada_em = now() WHERE id = $1', [demandaId]);
    return;
  }
  await registrarEvento(client, { demandaId, autorId, tipo: 'checklist', texto: linha, interno: true });
}

function lerTexto(valor) {
  const t = texto(valor).replace(/\s+/g, ' ');
  if (!t) return { erro: 'Escreva o item da checklist.' };
  if (t.length > LIMITES.item) return { erro: `O item pode ter até ${LIMITES.item} caracteres.` };
  return { t };
}
async function buscarItem(client, demandaId, id) {
  return (await client.query('SELECT * FROM demanda_checklist WHERE id = $1 AND demanda_id = $2 FOR UPDATE', [inteiro(id), demandaId])).rows[0] || null;
}
const NAO_ACHOU = { erro: 'Este item não existe mais. Recarregue a página.' };

// Cada ação devolve { erro } ou a linha do histórico (null = nada mudou)
const ACOES = {
  async criar(c, d, usuario, b) {
    const { erro, t } = lerTexto(b.texto);
    if (erro) return { erro };
    const { rows: [{ n }] } = await c.query('SELECT count(*)::int AS n FROM demanda_checklist WHERE demanda_id = $1', [d.id]);
    if (n >= LIMITES.itens) return { erro: `A checklist pode ter até ${LIMITES.itens} itens.` };
    await c.query(
      'INSERT INTO demanda_checklist (demanda_id, texto, posicao) VALUES ($1, $2, (SELECT COALESCE(max(posicao), 0) + 1 FROM demanda_checklist WHERE demanda_id = $1))', [d.id, t]
    );
    return { linha: `Adicionou: ${t}` };
  },
  async marcar(c, d, usuario, b) {
    const i = await buscarItem(c, d.id, b.item);
    if (!i) return NAO_ACHOU;
    const feito = b.feito === '1';
    if (i.feito === feito) return {};
    await c.query('UPDATE demanda_checklist SET feito = $2, feito_por = $3, feito_em = CASE WHEN $2 THEN now() END WHERE id = $1', [i.id, feito, feito ? usuario.id : null]);
    return { linha: `${feito ? 'Concluiu' : 'Desmarcou'}: ${i.texto}` };
  },
  async editar(c, d, usuario, b) {
    const { erro, t } = lerTexto(b.texto);
    if (erro) return { erro };
    const i = await buscarItem(c, d.id, b.item);
    if (!i) return NAO_ACHOU;
    if (i.texto === t) return {};
    await c.query('UPDATE demanda_checklist SET texto = $2 WHERE id = $1', [i.id, t]);
    return { linha: `Alterou: ${i.texto} → ${t}` };
  },
  async excluir(c, d, usuario, b) {
    const i = await buscarItem(c, d.id, b.item);
    if (!i) return NAO_ACHOU;
    await c.query('DELETE FROM demanda_checklist WHERE id = $1', [i.id]);
    return { linha: `Excluiu: ${i.texto}` };
  },
};

// { erro, status } ou { itens }
async function executar(demanda, usuario, acao, corpo) {
  if (!Object.prototype.hasOwnProperty.call(ACOES, acao)) return { erro: 'Ação desconhecida.', status: 404 };
  const r = await db.transacao(async (client) => {
    // Uma alteração por vez em cada demanda (e a demanda pode ter sido encerrada em outra tela)
    const { rows: [d] } = await client.query('SELECT encerrada FROM demandas WHERE id = $1 AND excluida_em IS NULL FOR UPDATE', [demanda.id]);
    if (!d || d.encerrada) return { erro: 'A demanda está encerrada: a checklist não muda mais.' };
    const x = await ACOES[acao](client, demanda, usuario, corpo);
    if (x.linha) await registrar(client, demanda.id, usuario.id, x.linha);
    return x;
  });
  if (r.erro) return { erro: r.erro, status: 400 };
  if (r.linha) await voalleFluxo.aposChecklist(demanda, usuario.id, r.linha);
  return { itens: await listar(demanda.id) };
}

module.exports = { LIMITES, listar, executar };
