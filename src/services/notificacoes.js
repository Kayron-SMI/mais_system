// Central de notificações: cada evento do histórico gera avisos para as pessoas certas.
// Regras: nunca notifica o autor; eventos internos só chegam a membros da equipe da demanda.
const db = require('../db');
const { fmtData, sqlTemFuncao, sqlMembroEquipe } = require('../helpers');

function resumo(texto, max = 160) {
  const t = String(texto || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

// Destinatários e título de cada tipo de evento
function montar(e, d, autor, membros) {
  const dados = e.dados || {};
  const n = `#${d.id}`;
  const solicitanteEResp = [d.solicitante_id, d.responsavel_id];
  const autorEhEquipe = membros.includes(e.autor_id);
  const prazoMudou = dados.prazo && dados.prazo !== dados.prazoAnterior;
  const itens = []; // { ids, titulo }

  switch (e.tipo) {
    case 'abertura':
      // Encaminhada na abertura: a pessoa escolhida recebe o aviso próprio (e não o genérico)
      if (dados.encaminhadaPara) itens.push({ ids: [dados.encaminhadaPara], titulo: `Demanda ${n} encaminhada para você: ${d.titulo}` });
      itens.push({ ids: membros, titulo: `Nova demanda ${n}: ${d.titulo}` });
      break;
    case 'triagem':
      if (dados.responsavelId && dados.responsavelId !== dados.responsavelAnteriorId) {
        itens.push({ ids: [dados.responsavelId], titulo: `Você é o responsável pela demanda ${n}` });
      }
      itens.push({
        ids: solicitanteEResp,
        titulo: prazoMudou ? `Prazo ${dados.prazoAnterior ? 'alterado' : 'definido'} em ${n}: ${fmtData(dados.prazo)}` : `Demanda ${n} triada`,
      });
      break;
    case 'assumir':
      itens.push({ ids: [d.solicitante_id, dados.anteriorId], titulo: `${autor} assumiu a demanda ${n}` });
      break;
    case 'andamento':
      itens.push({
        ids: solicitanteEResp,
        titulo: prazoMudou ? `Prazo alterado em ${n}: ${fmtData(dados.prazo)}` : `Novo andamento em ${n}: ${dados.statusNome || ''}`.trim(),
      });
      break;
    case 'comentario': {
      // Quem acompanha (função "Ver todas as demandas": nem equipe nem solicitante) avisa os dois lados
      const ladoEquipe = d.responsavel_id ? [d.responsavel_id] : membros;
      const acompanhamento = !autorEhEquipe && e.autor_id !== d.solicitante_id;
      itens.push({
        ids: autorEhEquipe ? solicitanteEResp : acompanhamento ? [d.solicitante_id, ...ladoEquipe] : ladoEquipe,
        titulo: `Novo comentário de ${autor} em ${n}`,
      });
      break;
    }
    case 'apontamento':
      itens.push({ ids: membros, titulo: `Apontamento interno de ${autor} em ${n}` });
      break;
    case 'reabertura':
      itens.push({ ids: solicitanteEResp, titulo: `Demanda ${n} reaberta` });
      break;
    case 'voalle_envio':
      itens.push({ ids: solicitanteEResp, titulo: `Demanda ${n} registrada na Voalle${dados.protocolo ? ` (protocolo ${dados.protocolo})` : ''}` });
      break;
    case 'solicitante':
      // Nova pessoa cadastrada como solicitante passa a acompanhar a demanda
      itens.push({ ids: [d.solicitante_id], titulo: `Você foi definido como solicitante da demanda ${n}` });
      itens.push({ ids: [d.responsavel_id], titulo: `Solicitante ${dados.deNome ? 'alterado' : 'definido'} em ${n}` });
      break;
    case 'edicao':
      itens.push({ ids: solicitanteEResp, titulo: `Título e descrição alterados em ${n}` });
      break;
    case 'transferencia': {
      // Membros aqui já são os da equipe nova. A pessoa escolhida recebe o aviso dela; sem pessoa, a equipe nova.
      const destino = dados.responsavelNome || dados.equipeNome || '';
      if (dados.responsavelId) itens.push({ ids: [dados.responsavelId], titulo: `Demanda ${n} transferida para você: ${d.titulo}` });
      else if (dados.equipeId !== dados.equipeAnteriorId) itens.push({ ids: membros, titulo: `Demanda ${n} transferida para a equipe ${dados.equipeNome}: ${d.titulo}` });
      itens.push({ ids: [d.solicitante_id, dados.responsavelAnteriorId], titulo: `Demanda ${n} transferida para ${destino}` });
      break;
    }
    case 'voalle_falha':
      itens.push({ ids: d.responsavel_id ? [d.responsavel_id] : membros, titulo: `Falha na integração com a Voalle em ${n}` });
      break;
    default:
      break; // voalle_sync, voalle_status: só histórico
  }
  return itens;
}

// Chamado por registrarEvento (mesma transação)
async function notificarEvento(executor, evento, { qtdImagens = 0 } = {}) {
  const ex = executor || db;
  const { rows: [d] } = await ex.query(
    `SELECT id, titulo, CASE WHEN sem_solicitante THEN NULL ELSE solicitante_id END AS solicitante_id, responsavel_id, equipe_id
       FROM demandas WHERE id = $1`, [evento.demanda_id]
  );
  if (!d) return;
  const { rows: m } = await ex.query(
    `SELECT id FROM usuarios WHERE ativo AND ${sqlTemFuncao('atendimento')} AND ${sqlMembroEquipe('$1')}`, [d.equipe_id]
  );
  const membros = m.map((r) => r.id);
  const { rows: [a] } = await ex.query('SELECT nome FROM usuarios WHERE id = $1', [evento.autor_id]);
  const autor = a ? a.nome : 'Sistema';

  const texto = resumo(evento.texto) + (qtdImagens ? ` (${qtdImagens} ${qtdImagens > 1 ? 'imagens' : 'imagem'})` : '');
  const jaNotificados = new Set([evento.autor_id]);
  for (const item of montar(evento, d, autor, membros)) {
    const ids = [...new Set(item.ids.filter(Boolean))]
      .filter((id) => !jaNotificados.has(id))
      .filter((id) => !evento.interno || membros.includes(id));
    for (const id of ids) {
      jaNotificados.add(id);
      await ex.query(
        `INSERT INTO notificacoes (usuario_id, demanda_id, evento_id, tipo, titulo, texto)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, d.id, evento.id, evento.tipo, item.titulo, texto || null]
      );
    }
  }
}

async function contarNaoLidas(usuarioId) {
  const { rows } = await db.query('SELECT count(*)::int AS n FROM notificacoes WHERE usuario_id = $1 AND NOT lida', [usuarioId]);
  return rows[0].n;
}

// Para o navegador saber o que chegou sem recarregar: a maior id do usuário (lidas ou não) e as não lidas depois de "desde"
async function ultimaId(usuarioId) {
  const { rows } = await db.query('SELECT COALESCE(max(id), 0)::int AS id FROM notificacoes WHERE usuario_id = $1', [usuarioId]);
  return rows[0].id;
}
async function novasDesde(usuarioId, desde, limite = 5) {
  const { rows } = await db.query(
    `SELECT id, titulo, texto FROM notificacoes WHERE usuario_id = $1 AND id > $2 AND NOT lida ORDER BY id DESC LIMIT $3`,
    [usuarioId, desde, limite]
  );
  return rows;
}

async function listar(usuarioId, { somenteNaoLidas = false, limite = 200 } = {}) {
  const { rows } = await db.query(
    `SELECT n.* FROM notificacoes n
      WHERE n.usuario_id = $1 AND ($2::boolean = FALSE OR NOT n.lida)
      ORDER BY n.criada_em DESC, n.id DESC LIMIT $3`,
    [usuarioId, somenteNaoLidas, limite]
  );
  return rows;
}

module.exports = { notificarEvento, contarNaoLidas, listar, ultimaId, novasDesde };
