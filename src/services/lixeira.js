// Lixeira de demandas.
// - moverParaLixeira: a demanda some de todas as telas, mas o histórico e as imagens ficam guardados.
// - restaurar: volta exatamente como estava.
// - apagarDefinitivamente: apaga demanda, histórico, imagens (banco e disco) e notificações;
//   fica só um registro em demandas_excluidas.
// Tudo sempre restrito às equipes em que o usuário atende (separação entre equipes).
const fs = require('fs');
const db = require('../db');
const { registrarEvento } = require('./eventos');
const { buscarDemanda } = require('./demandas');
const { caminhoArquivo } = require('./anexos');

async function moverParaLixeira(demanda, usuario, motivo) {
  await db.transacao(async (client) => {
    await client.query(
      'UPDATE demandas SET excluida_em = now(), excluida_por = $1, motivo_exclusao = $2 WHERE id = $3 AND excluida_em IS NULL',
      [usuario.id, motivo, demanda.id]
    );
    // Notificações levariam para uma demanda que não abre mais
    await client.query('DELETE FROM notificacoes WHERE demanda_id = $1', [demanda.id]);
    // Registro direto no histórico (sem gerar notificação), para aparecer se a demanda for restaurada
    await client.query(
      `INSERT INTO eventos (demanda_id, autor_id, tipo, texto, interno) VALUES ($1, $2, 'apontamento', $3, TRUE)`,
      [demanda.id, usuario.id, `Demanda movida para a lixeira. Motivo: ${motivo}`]
    );
  });
}

// Demanda da lixeira de uma das equipes do usuário (ou null)
async function buscarNaLixeira(id, equipeIds, executor = db) {
  const d = await buscarDemanda(id, executor, { incluirExcluidas: true });
  return d && d.excluida_em && equipeIds.includes(d.equipe_id) ? d : null;
}

async function restaurar(id, usuario) {
  return db.transacao(async (client) => {
    const d = await buscarNaLixeira(id, usuario.equipes_ids, client);
    if (!d) return null;
    await client.query('UPDATE demandas SET excluida_em = NULL, excluida_por = NULL, motivo_exclusao = NULL WHERE id = $1', [id]);
    await registrarEvento(client, {
      demandaId: id, autorId: usuario.id, tipo: 'apontamento', interno: true,
      texto: 'Demanda restaurada da lixeira.',
    });
    return d;
  });
}

async function apagarDefinitivamente(id, usuario) {
  const resultado = await db.transacao(async (client) => {
    const d = await buscarNaLixeira(id, usuario.equipes_ids, client);
    if (!d) return null;
    const { rows: anexos } = await client.query('SELECT arquivo FROM anexos WHERE demanda_id = $1', [id]);
    const { rows: [contagem] } = await client.query(
      `SELECT (SELECT count(*) FROM eventos WHERE demanda_id = $1)::int AS eventos,
              (SELECT count(*) FROM anexos WHERE demanda_id = $1)::int AS imagens`,
      [id]
    );
    await client.query(
      `INSERT INTO demandas_excluidas
         (demanda_id, titulo, equipe_id, equipe_nome, solicitante_id, solicitante_nome, voalle_protocolo, motivo, resumo, excluida_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [d.id, d.titulo, d.equipe_id, d.equipe_nome, d.solicitante_id, d.solicitante_nome, d.voalle_protocolo,
        d.motivo_exclusao || 'Sem motivo informado',
        JSON.stringify({
          descricao: d.descricao, status: d.status_nome, responsavel: d.responsavel_nome, prazo: d.prazo,
          criada_em: d.criada_em, encerrada: d.encerrada, enviada_lixeira_em: d.excluida_em, ...contagem,
        }),
        usuario.id]
    );
    await client.query('DELETE FROM demandas WHERE id = $1', [id]);
    return { d, arquivos: anexos.map((a) => a.arquivo) };
  });
  if (!resultado) return null;
  // Só depois de confirmada a exclusão no banco, apaga as imagens do disco
  for (const arquivo of resultado.arquivos) fs.unlink(caminhoArquivo(arquivo), () => {});
  return resultado.d;
}

// Demandas na lixeira das equipes (lista de ids)
async function listarLixeira(equipeIds) {
  const { rows } = await db.query(
    `SELECT d.id, d.titulo, d.voalle_protocolo, d.excluida_em, d.motivo_exclusao, eq.nome AS equipe_nome,
            CASE WHEN d.sem_solicitante THEN 'Sem solicitante' ELSE COALESCE(d.solicitante_externo, s.nome) END AS solicitante_nome, x.nome AS excluida_por_nome,
            (SELECT count(*) FROM eventos e WHERE e.demanda_id = d.id)::int AS qtd_eventos,
            (SELECT count(*) FROM anexos a WHERE a.demanda_id = d.id)::int AS qtd_imagens
       FROM demandas d
       JOIN usuarios s ON s.id = d.solicitante_id
       LEFT JOIN usuarios x ON x.id = d.excluida_por
       LEFT JOIN equipes eq ON eq.id = d.equipe_id
      WHERE d.equipe_id = ANY($1::int[]) AND d.excluida_em IS NOT NULL
      ORDER BY d.excluida_em DESC`,
    [equipeIds]
  );
  return rows;
}

async function contarLixeira(equipeIds) {
  const { rows } = await db.query(
    'SELECT count(*)::int AS n FROM demandas WHERE equipe_id = ANY($1::int[]) AND excluida_em IS NOT NULL', [equipeIds]
  );
  return rows[0].n;
}

module.exports = { moverParaLixeira, restaurar, apagarDefinitivamente, listarLixeira, contarLixeira };
