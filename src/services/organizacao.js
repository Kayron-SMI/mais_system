// Organização pessoal: quadro estilo Trello, um por usuário e PRIVADO, menos os cartões em que o dono marcou alguém.
// Toda consulta filtra por usuario_id (o dono); nada aqui toca em demandas nem na Voalle.
// Exceção (Membros): a pessoa marcada (org_cartao_membros.compartilhado_em preenchido) vê SÓ aquele cartão, em
// "Compartilhados comigo", e pode comentar, marcar a checklist e concluir (cartaoAcessivel). O resto é só do dono.
// Listas e cartões podem ser arquivados (somem do quadro e ficam em "Arquivados") ou excluídos de vez.
const db = require('../db');
const { sqlTemFuncao, hoje } = require('../helpers');

const COR_RE = /^#[0-9a-fA-F]{6}$/;
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;
const LISTAS_INICIAIS = ['A fazer', 'Em andamento', 'Concluído'];
const ETIQUETAS_INICIAIS = [
  ['', '#2e7d32'], ['', '#f2a600'], ['', '#ef6c00'], ['', '#d32f2f'], ['', '#1976d2'], ['', '#00838f'],
];
const LIMITES = { titulo: 300, lista: 120, descricao: 10000, comentario: 5000, item: 500, etiqueta: 60 };

function erro(msg, status = 400) {
  const e = new Error(msg);
  e.org = true;
  e.status = status;
  return e;
}
function cor(v, obrigatoria = false) {
  const s = String(v ?? '').trim();
  if (!s) { if (obrigatoria) throw erro('Escolha uma cor.'); return null; }
  if (!COR_RE.test(s)) throw erro('Cor inválida. Use o formato #RRGGBB (ex.: #1976d2).');
  return s.toLowerCase();
}
function data(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (!DATA_RE.test(s) || Number.isNaN(Date.parse(s + 'T00:00:00Z'))) throw erro('Data inválida.');
  return s;
}
function txt(v, max, nome, obrigatorio = true) {
  const s = String(v ?? '').trim();
  if (obrigatorio && !s) throw erro(`Informe ${nome}.`);
  if (s.length > max) throw erro(`Texto muito longo em ${nome} (máximo ${max} caracteres).`);
  return s;
}
function num(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw erro('Item não encontrado.', 404);
  return n;
}
function listaIds(v) {
  const arr = String(v || '').split(',').filter(Boolean).map(num);
  if (arr.length > 2000 || new Set(arr).size !== arr.length) throw erro('Ordem inválida.');
  return arr;
}
const sim = (v) => v === true || v === '1' || v === 'true';
const fmt = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');

// Cria as listas e etiquetas iniciais só no primeiro acesso (depois a pessoa pode apagar tudo)
async function iniciar(uid) {
  const { rowCount } = await db.query('UPDATE usuarios SET org_iniciado = TRUE WHERE id = $1 AND NOT org_iniciado', [uid]);
  if (!rowCount) return;
  for (const [i, titulo] of LISTAS_INICIAIS.entries()) {
    await db.query('INSERT INTO org_listas (usuario_id, titulo, posicao) VALUES ($1, $2, $3)', [uid, titulo, i + 1]);
  }
  for (const [nome, c] of ETIQUETAS_INICIAIS) {
    await db.query('INSERT INTO org_etiquetas (usuario_id, nome, cor) VALUES ($1, $2, $3)', [uid, nome, c]);
  }
}

// Cartão (k) compartilhado com a pessoa $n: marcada, e nem o cartão nem a lista estão arquivados
const sqlCompartilhado = (n) => `(k.arquivado_em IS NULL
  AND EXISTS (SELECT 1 FROM org_listas l WHERE l.id = k.lista_id AND l.arquivada_em IS NULL)
  AND EXISTS (SELECT 1 FROM usuarios d WHERE d.id = k.usuario_id AND d.ativo AND d.excluido_em IS NULL)
  AND EXISTS (SELECT 1 FROM org_cartao_membros m WHERE m.cartao_id = k.id AND m.usuario_id = $${n} AND m.compartilhado_em IS NOT NULL))`;

// Cartões de outras pessoas em que esta foi marcada (as etiquetas vão com nome e cor: são do quadro do dono)
async function compartilhadosComigo(uid) {
  const { rows } = await db.query(
    `SELECT k.id, k.titulo, k.descricao, k.cor, k.concluido, k.inicio, k.prazo, k.usuario_id AS dono_id, u.nome AS dono_nome,
            '{}'::int[] AS etiquetas,
            COALESCE((SELECT json_agg(json_build_object('nome', t.nome, 'cor', t.cor) ORDER BY t.id)
                        FROM org_cartao_etiquetas e JOIN org_etiquetas t ON t.id = e.etiqueta_id WHERE e.cartao_id = k.id), '[]') AS etqs,
            COALESCE((SELECT array_agg(m.usuario_id ORDER BY m.usuario_id) FROM org_cartao_membros m WHERE m.cartao_id = k.id AND m.compartilhado_em IS NOT NULL), '{}') AS membros,
            (SELECT count(*)::int FROM org_atividades a WHERE a.cartao_id = k.id AND a.tipo = 'comentario') AS comentarios,
            COALESCE((SELECT json_agg(json_build_object('id', i.id, 'texto', i.texto, 'feito', i.feito) ORDER BY i.posicao, i.id)
                        FROM org_checklist i WHERE i.cartao_id = k.id), '[]') AS checklist
       FROM org_cartoes k JOIN usuarios u ON u.id = k.usuario_id
      WHERE k.usuario_id <> $1 AND ${sqlCompartilhado(1)}
      ORDER BY k.concluido, k.prazo NULLS LAST, k.id`, [uid]
  );
  return rows;
}

// Quadro completo do usuário (listas ativas com os cartões ativos)
async function estado(uid) {
  const [listas, cartoes, etiquetas, arq, compartilhados] = await Promise.all([
    db.query('SELECT id, titulo, cor FROM org_listas WHERE usuario_id = $1 AND arquivada_em IS NULL ORDER BY posicao, id', [uid]),
    db.query(
      `SELECT c.id, c.lista_id, c.titulo, c.descricao, c.cor, c.concluido, c.inicio, c.prazo,
              COALESCE((SELECT array_agg(e.etiqueta_id ORDER BY e.etiqueta_id) FROM org_cartao_etiquetas e WHERE e.cartao_id = c.id), '{}') AS etiquetas,
              COALESCE((SELECT array_agg(m.usuario_id) FROM org_cartao_membros m WHERE m.cartao_id = c.id), '{}') AS membros,
              COALESCE((SELECT array_agg(m.usuario_id) FROM org_cartao_membros m WHERE m.cartao_id = c.id AND m.compartilhado_em IS NOT NULL), '{}') AS compartilhado,
              (SELECT count(*)::int FROM org_atividades a WHERE a.cartao_id = c.id AND a.tipo = 'comentario') AS comentarios,
              COALESCE((SELECT json_agg(json_build_object('id', i.id, 'texto', i.texto, 'feito', i.feito) ORDER BY i.posicao, i.id)
                          FROM org_checklist i WHERE i.cartao_id = c.id), '[]') AS checklist
         FROM org_cartoes c JOIN org_listas l ON l.id = c.lista_id
        WHERE c.usuario_id = $1 AND c.arquivado_em IS NULL AND l.arquivada_em IS NULL
        ORDER BY c.posicao, c.id`,
      [uid]
    ),
    db.query('SELECT id, nome, cor FROM org_etiquetas WHERE usuario_id = $1 ORDER BY id', [uid]),
    db.query(
      `SELECT (SELECT count(*)::int FROM org_listas WHERE usuario_id = $1 AND arquivada_em IS NOT NULL)
            + (SELECT count(*)::int FROM org_cartoes c JOIN org_listas l ON l.id = c.lista_id
                WHERE c.usuario_id = $1 AND c.arquivado_em IS NOT NULL AND l.arquivada_em IS NULL) AS n`,
      [uid]
    ),
    compartilhadosComigo(uid),
  ]);
  const porLista = {};
  for (const c of cartoes.rows) (porLista[c.lista_id] = porLista[c.lista_id] || []).push(c);
  return {
    listas: listas.rows.map((l) => ({ ...l, cartoes: porLista[l.id] || [] })),
    etiquetas: etiquetas.rows,
    arquivados: arq.rows[0].n,
    compartilhados,
  };
}

// Itens arquivados: listas (com a quantidade de cartões) e cartões de listas que estão no quadro
async function arquivados(uid) {
  const [listas, cartoes] = await Promise.all([
    db.query(
      `SELECT l.id, l.titulo, l.cor, l.arquivada_em,
              (SELECT count(*)::int FROM org_cartoes c WHERE c.lista_id = l.id) AS qtd_cartoes
         FROM org_listas l WHERE l.usuario_id = $1 AND l.arquivada_em IS NOT NULL ORDER BY l.arquivada_em DESC`,
      [uid]
    ),
    db.query(
      `SELECT c.id, c.titulo, c.cor, c.arquivado_em, l.titulo AS lista_titulo
         FROM org_cartoes c JOIN org_listas l ON l.id = c.lista_id
        WHERE c.usuario_id = $1 AND c.arquivado_em IS NOT NULL AND l.arquivada_em IS NULL
        ORDER BY c.arquivado_em DESC`,
      [uid]
    ),
  ]);
  return { listas: listas.rows, cartoes: cartoes.rows };
}

// Comentários e atividade de um cartão
async function detalhe(uid, cartaoId) {
  const k = await cartaoAcessivel(db, uid, cartaoId);
  const id = k.id;
  const { rows } = await db.query(
    `SELECT a.id, a.tipo, a.texto, a.criado_em, a.usuario_id, COALESCE(u.nome, 'Usuário removido') AS autor
       FROM org_atividades a LEFT JOIN usuarios u ON u.id = a.usuario_id
      WHERE a.cartao_id = $1
        -- Quem foi marcado não vê os nomes das listas do dono (o resto do quadro é privado)
        AND ($2 OR a.tipo = 'comentario' OR a.texto !~ '^(adicionou este cartão a|moveu este cartão de) ')
      ORDER BY a.criado_em DESC, a.id DESC LIMIT 300`,
    [id, k.usuario_id === uid]
  );
  return { atividades: rows };
}

// Pessoas ativas (nomes dos avatares). pode = tem a função Organização pessoal, então pode ser marcada num cartão
async function pessoas() {
  const { rows } = await db.query(`SELECT id, nome, ${sqlTemFuncao('organizacao')} AS pode FROM usuarios WHERE ativo AND excluido_em IS NULL ORDER BY nome`);
  return rows;
}

// ---------- Ações (sempre conferindo que o item é do usuário) ----------
async function minhaLista(c, uid, id, { ativa = true } = {}) {
  const { rows } = await c.query('SELECT id, titulo, arquivada_em FROM org_listas WHERE id = $1 AND usuario_id = $2', [num(id), uid]);
  if (!rows[0] || (ativa && rows[0].arquivada_em)) throw erro('Lista não encontrada.', 404);
  return rows[0];
}
async function meuCartao(c, uid, id) {
  const { rows } = await c.query(
    `SELECT c.*, l.titulo AS lista_titulo, l.arquivada_em AS lista_arquivada
       FROM org_cartoes c JOIN org_listas l ON l.id = c.lista_id WHERE c.id = $1 AND c.usuario_id = $2`,
    [num(id), uid]
  );
  if (!rows[0]) throw erro('Cartão não encontrado.', 404);
  return rows[0];
}
// O cartão, se é do usuário ou foi compartilhado com ele: só para ver, comentar, marcar a checklist e concluir
async function cartaoAcessivel(c, uid, id) {
  const { rows } = await c.query(`SELECT k.* FROM org_cartoes k WHERE k.id = $1 AND (k.usuario_id = $2 OR ${sqlCompartilhado(2)})`, [num(id), uid]);
  if (!rows[0]) throw erro('Cartão não encontrado, ou não está mais compartilhado com você.', 404);
  return rows[0];
}
// Avisa no sino os outros que participam de um cartão compartilhado (o dono e os marcados, menos quem fez)
async function avisarOutros(c, k, uid, titulo, texto) {
  await c.query(
    `INSERT INTO notificacoes (usuario_id, tipo, titulo, texto, link)
     SELECT u.id, 'organizacao', (SELECT nome FROM usuarios WHERE id = $2) || ' ' || $3::text, $4, '/organizacao?cartao=' || $1::int
       FROM usuarios u WHERE u.ativo AND u.id <> $2 AND (u.id IN (SELECT usuario_id FROM org_cartao_membros WHERE cartao_id = $1 AND compartilhado_em IS NOT NULL)
         OR (u.id = $5 AND EXISTS (SELECT 1 FROM org_cartao_membros WHERE cartao_id = $1 AND compartilhado_em IS NOT NULL)))`,
    [k.id, uid, titulo, texto, k.usuario_id]
  );
}
async function meuItem(c, uid, id) {
  const { rows } = await c.query(
    'SELECT i.*, c.id AS cartao_id FROM org_checklist i JOIN org_cartoes c ON c.id = i.cartao_id WHERE i.id = $1 AND c.usuario_id = $2',
    [num(id), uid]
  );
  if (!rows[0]) throw erro('Item da checklist não encontrado.', 404);
  return rows[0];
}
async function minhaEtiqueta(c, uid, id) {
  const { rows } = await c.query('SELECT * FROM org_etiquetas WHERE id = $1 AND usuario_id = $2', [num(id), uid]);
  if (!rows[0]) throw erro('Etiqueta não encontrada.', 404);
  return rows[0];
}
const atividade = (c, cartaoId, uid, texto) =>
  c.query("INSERT INTO org_atividades (cartao_id, usuario_id, tipo, texto) VALUES ($1, $2, 'atividade', $3)", [cartaoId, uid, texto]);
const tocar = (c, cartaoId) => c.query('UPDATE org_cartoes SET atualizado_em = now() WHERE id = $1', [cartaoId]);
const proximaPosicaoLista = (uid) => `(SELECT COALESCE(max(posicao), 0) + 1 FROM org_listas WHERE usuario_id = ${uid})`;

const ACOES = {
  // Listas
  async 'lista-criar'(c, uid, b) {
    const titulo = txt(b.titulo, LIMITES.lista, 'o título da lista');
    await c.query(`INSERT INTO org_listas (usuario_id, titulo, posicao) VALUES ($1, $2, ${proximaPosicaoLista(Number(uid))})`, [uid, titulo]);
  },
  async 'lista-renomear'(c, uid, b) {
    const l = await minhaLista(c, uid, b.id);
    await c.query('UPDATE org_listas SET titulo = $1 WHERE id = $2', [txt(b.titulo, LIMITES.lista, 'o título da lista'), l.id]);
  },
  async 'lista-cor'(c, uid, b) {
    const l = await minhaLista(c, uid, b.id);
    await c.query('UPDATE org_listas SET cor = $1 WHERE id = $2', [cor(b.cor), l.id]);
  },
  async 'lista-ordem'(c, uid, b) {
    await c.query(
      `UPDATE org_listas l SET posicao = x.ord FROM unnest($2::int[]) WITH ORDINALITY AS x(id, ord)
        WHERE l.id = x.id AND l.usuario_id = $1`,
      [uid, listaIds(b.ids)]
    );
  },
  async 'lista-arquivar'(c, uid, b) {
    const l = await minhaLista(c, uid, b.id);
    await c.query('UPDATE org_listas SET arquivada_em = now() WHERE id = $1', [l.id]);
  },
  async 'lista-restaurar'(c, uid, b) {
    const l = await minhaLista(c, uid, b.id, { ativa: false });
    await c.query(`UPDATE org_listas SET arquivada_em = NULL, posicao = ${proximaPosicaoLista(Number(uid))} WHERE id = $1`, [l.id]);
  },
  async 'lista-excluir'(c, uid, b) {
    const l = await minhaLista(c, uid, b.id, { ativa: false });
    await c.query('DELETE FROM org_listas WHERE id = $1', [l.id]); // cartões saem junto (cascata)
  },

  // Cartões
  async 'cartao-criar'(c, uid, b) {
    const l = await minhaLista(c, uid, b.lista_id);
    const titulo = txt(b.titulo, LIMITES.titulo, 'o título do cartão');
    const { rows } = await c.query(
      `INSERT INTO org_cartoes (usuario_id, lista_id, titulo, posicao)
       VALUES ($1, $2, $3, (SELECT COALESCE(max(posicao), 0) + 1 FROM org_cartoes WHERE lista_id = $2)) RETURNING id`,
      [uid, l.id, titulo]
    );
    await atividade(c, rows[0].id, uid, `adicionou este cartão a ${l.titulo}`);
    return { cartao: rows[0].id };
  },
  async 'cartao-titulo'(c, uid, b) {
    const k = await meuCartao(c, uid, b.id);
    await c.query('UPDATE org_cartoes SET titulo = $1, atualizado_em = now() WHERE id = $2', [txt(b.titulo, LIMITES.titulo, 'o título do cartão'), k.id]);
    return { cartao: k.id };
  },
  async 'cartao-descricao'(c, uid, b) {
    const k = await meuCartao(c, uid, b.id);
    const d = txt(b.descricao, LIMITES.descricao, 'a descrição', false);
    await c.query('UPDATE org_cartoes SET descricao = $1, atualizado_em = now() WHERE id = $2', [d || null, k.id]);
    return { cartao: k.id };
  },
  async 'cartao-cor'(c, uid, b) {
    const k = await meuCartao(c, uid, b.id);
    await c.query('UPDATE org_cartoes SET cor = $1, atualizado_em = now() WHERE id = $2', [cor(b.cor), k.id]);
    return { cartao: k.id };
  },
  async 'cartao-datas'(c, uid, b) {
    const k = await meuCartao(c, uid, b.id);
    const inicio = data(b.inicio);
    const prazo = data(b.prazo);
    if (inicio && prazo && inicio > prazo) throw erro('A data de início não pode ser depois da data de entrega.');
    await c.query('UPDATE org_cartoes SET inicio = $1, prazo = $2, atualizado_em = now() WHERE id = $3', [inicio, prazo, k.id]);
    if ((k.prazo || null) !== prazo) {
      await atividade(c, k.id, uid, prazo ? `definiu a data de entrega para ${fmt(prazo)}` : 'removeu a data de entrega');
    }
    return { cartao: k.id };
  },
  async 'cartao-concluir'(c, uid, b) {
    const k = await cartaoAcessivel(c, uid, b.id);
    const v = sim(b.concluido);
    if (k.concluido === v) return { cartao: k.id };
    await c.query('UPDATE org_cartoes SET concluido = $1, atualizado_em = now() WHERE id = $2', [v, k.id]);
    await atividade(c, k.id, uid, v ? 'marcou este cartão como concluído' : 'marcou este cartão como não concluído');
    await avisarOutros(c, k, uid, `${v ? 'concluiu' : 'reabriu'} o cartão: ${k.titulo}`, null);
    return { cartao: k.id };
  },
  // Move para outra lista (ou outra posição). ids = ordem final da lista de destino; sem ids, vai para o fim
  async 'cartao-mover'(c, uid, b) {
    const k = await meuCartao(c, uid, b.id);
    const destino = await minhaLista(c, uid, b.lista_id);
    if (destino.id !== k.lista_id) {
      await c.query(
        `UPDATE org_cartoes SET lista_id = $1, atualizado_em = now(),
                posicao = (SELECT COALESCE(max(posicao), 0) + 1 FROM org_cartoes WHERE lista_id = $1) WHERE id = $2`,
        [destino.id, k.id]
      );
      await atividade(c, k.id, uid, `moveu este cartão de ${k.lista_titulo} para ${destino.titulo}`);
    }
    if (b.ids) {
      await c.query(
        `UPDATE org_cartoes k SET posicao = x.ord FROM unnest($3::int[]) WITH ORDINALITY AS x(id, ord)
          WHERE k.id = x.id AND k.usuario_id = $1 AND k.lista_id = $2`,
        [uid, destino.id, listaIds(b.ids)]
      );
    }
    return { cartao: k.id };
  },
  async 'cartao-arquivar'(c, uid, b) {
    const k = await meuCartao(c, uid, b.id);
    await c.query('UPDATE org_cartoes SET arquivado_em = now() WHERE id = $1', [k.id]);
    await atividade(c, k.id, uid, 'arquivou este cartão');
  },
  async 'cartao-restaurar'(c, uid, b) {
    const k = await meuCartao(c, uid, b.id);
    if (k.lista_arquivada) throw erro(`A lista "${k.lista_titulo}" está arquivada. Restaure a lista primeiro.`);
    await c.query(
      'UPDATE org_cartoes SET arquivado_em = NULL, posicao = (SELECT COALESCE(max(posicao), 0) + 1 FROM org_cartoes WHERE lista_id = $2) WHERE id = $1',
      [k.id, k.lista_id]
    );
    await atividade(c, k.id, uid, 'restaurou este cartão');
  },
  async 'cartao-excluir'(c, uid, b) {
    const k = await meuCartao(c, uid, b.id);
    await c.query('DELETE FROM org_cartoes WHERE id = $1', [k.id]);
  },
  async 'cartao-etiqueta'(c, uid, b) {
    const k = await meuCartao(c, uid, b.id);
    const e = await minhaEtiqueta(c, uid, b.etiqueta_id);
    if (sim(b.marcar)) await c.query('INSERT INTO org_cartao_etiquetas VALUES ($1, $2) ON CONFLICT DO NOTHING', [k.id, e.id]);
    else await c.query('DELETE FROM org_cartao_etiquetas WHERE cartao_id = $1 AND etiqueta_id = $2', [k.id, e.id]);
    await tocar(c, k.id);
    return { cartao: k.id };
  },
  async 'cartao-membro'(c, uid, b) {
    const k = await meuCartao(c, uid, b.id);
    if (sim(b.marcar)) {
      const { rows: [pessoa] } = await c.query(`SELECT id, nome FROM usuarios WHERE id = $1 AND ativo AND excluido_em IS NULL AND ${sqlTemFuncao('organizacao')}`, [num(b.usuario_id)]);
      if (!pessoa) throw erro('Pessoa não encontrada, ou o perfil dela não tem a Organização pessoal.', 404);
      // Marcação antiga (só informativa): marcar de novo passa a compartilhar
      const r = await c.query(
        `INSERT INTO org_cartao_membros (cartao_id, usuario_id, compartilhado_em) VALUES ($1, $2, now())
         ON CONFLICT (cartao_id, usuario_id) DO UPDATE SET compartilhado_em = now() WHERE org_cartao_membros.compartilhado_em IS NULL`, [k.id, pessoa.id]
      );
      if (r.rowCount) {
        await atividade(c, k.id, uid, pessoa.id === uid ? 'marcou a si neste cartão' : `compartilhou este cartão com ${pessoa.nome}`);
        if (pessoa.id !== uid) {
          await c.query(
            `INSERT INTO notificacoes (usuario_id, tipo, titulo, texto, link)
             SELECT $1, 'organizacao', nome || ' marcou você no cartão: ' || $3::text, $4, $5 FROM usuarios WHERE id = $2`,
            [pessoa.id, uid, k.titulo, k.prazo ? `Entrega: ${fmt(k.prazo)}` : null, `/organizacao?cartao=${k.id}`]
          );
        }
      }
    } else {
      await c.query('DELETE FROM org_cartao_membros WHERE cartao_id = $1 AND usuario_id = $2', [k.id, num(b.usuario_id)]);
    }
    await tocar(c, k.id);
    return { cartao: k.id };
  },

  // A pessoa marcada sai do cartão (some de "Compartilhados comigo")
  async 'cartao-sair'(c, uid, b) {
    const k = await cartaoAcessivel(c, uid, b.id);
    if (k.usuario_id === uid) throw erro('Este cartão é seu.');
    await c.query('DELETE FROM org_cartao_membros WHERE cartao_id = $1 AND usuario_id = $2', [k.id, uid]);
    await atividade(c, k.id, uid, 'saiu deste cartão');
  },

  // Checklist
  async 'check-criar'(c, uid, b) {
    const k = await meuCartao(c, uid, b.id);
    await c.query(
      'INSERT INTO org_checklist (cartao_id, texto, posicao) VALUES ($1, $2, (SELECT COALESCE(max(posicao), 0) + 1 FROM org_checklist WHERE cartao_id = $1))',
      [k.id, txt(b.texto, LIMITES.item, 'o item')]
    );
    await tocar(c, k.id);
    return { cartao: k.id };
  },
  async 'check-marcar'(c, uid, b) {
    const { rows: [i] } = await c.query('SELECT * FROM org_checklist WHERE id = $1', [num(b.item)]);
    if (!i) throw erro('Item da checklist não encontrado.', 404);
    await cartaoAcessivel(c, uid, i.cartao_id);
    const v = sim(b.feito);
    await c.query('UPDATE org_checklist SET feito = $1 WHERE id = $2', [v, i.id]);
    if (v && !i.feito) await atividade(c, i.cartao_id, uid, `concluiu "${i.texto}" na checklist`);
    await tocar(c, i.cartao_id);
    return { cartao: i.cartao_id };
  },
  async 'check-editar'(c, uid, b) {
    const i = await meuItem(c, uid, b.item);
    await c.query('UPDATE org_checklist SET texto = $1 WHERE id = $2', [txt(b.texto, LIMITES.item, 'o item'), i.id]);
    return { cartao: i.cartao_id };
  },
  async 'check-excluir'(c, uid, b) {
    const i = await meuItem(c, uid, b.item);
    await c.query('DELETE FROM org_checklist WHERE id = $1', [i.id]);
    return { cartao: i.cartao_id };
  },

  // Comentários
  async 'comentario-criar'(c, uid, b) {
    const k = await cartaoAcessivel(c, uid, b.id);
    const comentario = txt(b.texto, LIMITES.comentario, 'o comentário');
    await c.query("INSERT INTO org_atividades (cartao_id, usuario_id, tipo, texto) VALUES ($1, $2, 'comentario', $3)", [k.id, uid, comentario]);
    await avisarOutros(c, k, uid, `comentou no cartão: ${k.titulo}`, comentario.length > 160 ? `${comentario.slice(0, 159)}…` : comentario);
    await tocar(c, k.id);
    return { cartao: k.id };
  },
  async 'comentario-excluir'(c, uid, b) {
    // Cada um exclui os próprios comentários, enquanto vê o cartão
    const { rows } = await c.query(
      `DELETE FROM org_atividades a USING org_cartoes k
        WHERE a.id = $1 AND a.cartao_id = k.id AND a.usuario_id = $2 AND (k.usuario_id = $2 OR ${sqlCompartilhado(2)}) AND a.tipo = 'comentario' RETURNING a.cartao_id`,
      [num(b.comentario), uid]
    );
    if (!rows[0]) throw erro('Comentário não encontrado.', 404);
    return { cartao: rows[0].cartao_id };
  },

  // Etiquetas do quadro (nome opcional + cor)
  async 'etiqueta-criar'(c, uid, b) {
    const { rows } = await c.query('INSERT INTO org_etiquetas (usuario_id, nome, cor) VALUES ($1, $2, $3) RETURNING id',
      [uid, txt(b.nome, LIMITES.etiqueta, 'o nome da etiqueta', false), cor(b.cor, true)]);
    if (b.id) {
      const k = await meuCartao(c, uid, b.id);
      await c.query('INSERT INTO org_cartao_etiquetas VALUES ($1, $2) ON CONFLICT DO NOTHING', [k.id, rows[0].id]);
      return { cartao: k.id };
    }
    return {};
  },
  async 'etiqueta-editar'(c, uid, b) {
    const e = await minhaEtiqueta(c, uid, b.etiqueta_id);
    await c.query('UPDATE org_etiquetas SET nome = $1, cor = $2 WHERE id = $3',
      [txt(b.nome, LIMITES.etiqueta, 'o nome da etiqueta', false), cor(b.cor, true), e.id]);
    return b.id ? { cartao: num(b.id) } : {};
  },
  async 'etiqueta-excluir'(c, uid, b) {
    const e = await minhaEtiqueta(c, uid, b.etiqueta_id);
    await c.query('DELETE FROM org_etiquetas WHERE id = $1', [e.id]);
    return b.id ? { cartao: num(b.id) } : {};
  },
};

// Executa uma ação numa transação
async function executar(uid, acao, corpo = {}) {
  const fn = Object.prototype.hasOwnProperty.call(ACOES, acao) ? ACOES[acao] : null;
  if (!fn) throw erro('Ação desconhecida.', 404);
  return (await db.transacao((c) => fn(c, uid, corpo))) || {};
}

// Avisa no sino quem foi marcado quando a entrega é hoje ou venceu (até 7 dias), uma vez por data. Roda junto com os
// avisos de prazo das demandas (src/services/prazos.js).
async function avisarEntregas() {
  const { rowCount } = await db.query(
    `WITH novos AS (
       INSERT INTO org_avisos_prazo (cartao_id, usuario_id, prazo, tipo)
       SELECT k.id, m.usuario_id, k.prazo, CASE WHEN k.prazo = $1::date THEN 'hoje' ELSE 'vencido' END
         FROM org_cartoes k JOIN org_cartao_membros m ON m.cartao_id = k.id AND m.compartilhado_em IS NOT NULL AND m.usuario_id <> k.usuario_id
         JOIN usuarios u ON u.id = m.usuario_id AND u.ativo AND u.excluido_em IS NULL AND ${sqlTemFuncao('organizacao', 'u')}
         JOIN org_listas l ON l.id = k.lista_id AND l.arquivada_em IS NULL
        WHERE NOT k.concluido AND k.arquivado_em IS NULL AND k.prazo BETWEEN $1::date - 7 AND $1::date
       ON CONFLICT DO NOTHING RETURNING *)
     INSERT INTO notificacoes (usuario_id, tipo, titulo, texto, link)
     SELECT n.usuario_id, 'organizacao', CASE WHEN n.tipo = 'hoje' THEN 'Entrega hoje: ' ELSE 'Entrega vencida em ' || to_char(n.prazo, 'DD/MM/YYYY') || ': ' END || k.titulo,
            'Cartão compartilhado por ' || d.nome, '/organizacao?cartao=' || k.id
       FROM novos n JOIN org_cartoes k ON k.id = n.cartao_id JOIN usuarios d ON d.id = k.usuario_id`, [hoje()]
  );
  return rowCount;
}

module.exports = { avisarEntregas, iniciar, estado, arquivados, detalhe, pessoas, executar, ACOES: Object.keys(ACOES), LIMITES };
