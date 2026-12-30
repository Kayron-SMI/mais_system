// Formulários (função liberada por usuário): definição das perguntas, validação das respostas, acesso e resumo.
// Regras: cada formulário tem um dono; só o dono e as pessoas com quem ele compartilhou (que também tenham
// a função) veem e editam. Nem o admin vê os formulários de outra pessoa. O link público é /f/<token>.
const fs = require('fs');
const crypto = require('crypto');
const db = require('../db');
const { caminhoArquivo } = require('./anexos');

// Pergunta do tipo "nota": valores de 1 até N (2 a 10), cada um com um texto que o editor pode mudar.
// Padrão: de 1 a 5 com os textos abaixo. Perguntas antigas sem "rotulos" usam o padrão.
const NOTAS = ['Muito ruim', 'Ruim', 'Regular', 'Bom', 'Excelente'];
const NOTA_MIN = 2;
const NOTA_MAX = 10;
const rotulosNota = (c) => (Array.isArray(c.rotulos) && c.rotulos.length >= NOTA_MIN ? c.rotulos : NOTAS);
// Texto da nota mais próxima de um valor (ex.: média 4,3 → texto da nota 4); '' se a nota não tem texto
const rotuloNota = (rotulos, n) => rotulos[Math.min(rotulos.length, Math.max(1, Math.round(n))) - 1] || '';

const TIPOS = {
  curta: { rotulo: 'Resposta curta', icone: 'short_text', resposta: true },
  paragrafo: { rotulo: 'Parágrafo', icone: 'notes', resposta: true },
  multipla: { rotulo: 'Múltipla escolha', icone: 'radio_button_checked', resposta: true, opcoes: true },
  caixas: { rotulo: 'Caixas de seleção', icone: 'check_box', resposta: true, opcoes: true },
  lista: { rotulo: 'Lista suspensa', icone: 'arrow_drop_down_circle', resposta: true, opcoes: true },
  escala: { rotulo: 'Escala linear', icone: 'linear_scale', resposta: true },
  nota: { rotulo: 'Nota', icone: 'star_half', resposta: true, valores: NOTAS, min: NOTA_MIN, max: NOTA_MAX },
  numero: { rotulo: 'Número', icone: 'pin', resposta: true },
  email: { rotulo: 'E-mail', icone: 'alternate_email', resposta: true },
  data: { rotulo: 'Data', icone: 'event', resposta: true },
  hora: { rotulo: 'Hora', icone: 'schedule', resposta: true },
  secao: { rotulo: 'Título e descrição', icone: 'title', resposta: false },
  imagem: { rotulo: 'Imagem', icone: 'image', resposta: false },
};

const LIMITES = { campos: 200, opcoes: 50, titulo: 300, descricao: 2000, opcao: 200, curta: 500, paragrafo: 5000 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const novoToken = () => crypto.randomBytes(12).toString('base64url');
const novoIdCampo = () => 'c' + crypto.randomBytes(5).toString('hex');
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Limpa a lista de perguntas recebida do editor. imagensValidas: ids de formulario_imagens deste formulário
function normalizarCampos(lista, imagensValidas) {
  const vistos = new Set();
  const campos = [];
  for (const bruto of Array.isArray(lista) ? lista.slice(0, LIMITES.campos) : []) {
    if (!bruto || !TIPOS[bruto.tipo]) continue;
    let id = /^c[0-9a-f]{10}$/.test(bruto.id) && !vistos.has(bruto.id) ? bruto.id : novoIdCampo();
    while (vistos.has(id)) id = novoIdCampo();
    vistos.add(id);
    const c = { id, tipo: bruto.tipo, titulo: str(bruto.titulo, LIMITES.titulo), descricao: str(bruto.descricao, LIMITES.descricao) };
    if (TIPOS[c.tipo].resposta) c.obrigatorio = bruto.obrigatorio === true;
    if (TIPOS[c.tipo].opcoes) {
      const opcoes = [];
      for (const o of Array.isArray(bruto.opcoes) ? bruto.opcoes : []) {
        const t = str(o, LIMITES.opcao);
        if (t && !opcoes.includes(t)) opcoes.push(t);
        if (opcoes.length >= LIMITES.opcoes) break;
      }
      c.opcoes = opcoes.length ? opcoes : ['Opção 1'];
    }
    if (c.tipo === 'escala') {
      const min = bruto.min === 0 || bruto.min === '0' ? 0 : 1;
      const max = Math.min(10, Math.max(2, parseInt(bruto.max, 10) || 5));
      Object.assign(c, { min, max, rotuloMin: str(bruto.rotuloMin, 60), rotuloMax: str(bruto.rotuloMax, 60) });
    }
    if (c.tipo === 'nota') {
      const rotulos = (Array.isArray(bruto.rotulos) ? bruto.rotulos : NOTAS).slice(0, NOTA_MAX).map((t) => str(t, 60));
      while (rotulos.length < NOTA_MIN) rotulos.push('');
      c.rotulos = rotulos;
      // Tópico (indicador): perguntas com o mesmo tópico formam um indicador no resumo (ex.: "Qualidade das entregas")
      const topico = str(bruto.topico, 60).replace(/\s+/g, ' ');
      if (topico) c.topico = topico;
    }
    if (c.tipo === 'imagem') {
      const img = parseInt(bruto.imagemId, 10);
      c.imagemId = imagensValidas.includes(img) ? img : null;
    }
    campos.push(c);
  }
  return campos;
}

// Lê e valida as respostas enviadas (body do formulário público, campos c_<id>).
// Devolve { respostas, erros } — erros: { idDoCampo: 'mensagem' }
function lerRespostas(campos, body) {
  const respostas = {};
  const erros = {};
  for (const c of campos) {
    if (!TIPOS[c.tipo] || !TIPOS[c.tipo].resposta) continue;
    const bruto = body[`c_${c.id}`];
    let valor;
    if (c.tipo === 'caixas') {
      valor = [].concat(bruto || []).map((v) => String(v)).filter((v) => c.opcoes.includes(v));
      valor = [...new Set(valor)];
      if (!valor.length) valor = null;
    } else {
      valor = typeof bruto === 'string' ? bruto.trim() : Array.isArray(bruto) ? String(bruto[0] || '').trim() : '';
      if (!valor) valor = null;
    }
    if (valor === null) {
      if (c.obrigatorio) erros[c.id] = 'Esta pergunta é obrigatória.';
      continue;
    }
    let erro = null;
    switch (c.tipo) {
      case 'curta': if (valor.length > LIMITES.curta) erro = `Use no máximo ${LIMITES.curta} caracteres.`; break;
      case 'paragrafo': if (valor.length > LIMITES.paragrafo) erro = `Use no máximo ${LIMITES.paragrafo} caracteres.`; break;
      case 'multipla': case 'lista': if (!c.opcoes.includes(valor)) erro = 'Escolha uma das opções.'; break;
      case 'escala': {
        const n = Number(valor);
        if (!Number.isInteger(n) || n < c.min || n > c.max) erro = `Escolha um valor de ${c.min} a ${c.max}.`;
        else valor = n;
        break;
      }
      case 'nota': {
        const n = Number(valor);
        const qtd = rotulosNota(c).length;
        if (!Number.isInteger(n) || n < 1 || n > qtd) erro = `Escolha uma nota de 1 a ${qtd}.`;
        else valor = n;
        break;
      }
      case 'numero': {
        const n = Number(valor.replace(',', '.'));
        if (!/^-?\d+([.,]\d+)?$/.test(valor) || !Number.isFinite(n)) erro = 'Informe um número (ex.: 10 ou 2,5).';
        else valor = n;
        break;
      }
      case 'email': if (!EMAIL_RE.test(valor) || valor.length > 200) erro = 'Informe um e-mail válido.'; break;
      case 'data': if (!/^\d{4}-\d{2}-\d{2}$/.test(valor) || Number.isNaN(Date.parse(valor))) erro = 'Informe uma data válida.'; break;
      case 'hora': if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(valor)) erro = 'Informe uma hora válida.'; break;
      default: break;
    }
    if (erro) erros[c.id] = erro;
    else respostas[c.id] = valor;
  }
  return { respostas, erros };
}

// Formulário que o usuário pode abrir (dono ou compartilhado). Devolve null se não puder.
async function carregar(usuario, id) {
  const { rows: [f] } = await db.query(
    `SELECT f.*, d.nome AS dono_nome, (f.dono_id = $2) AS sou_dono
       FROM formularios f JOIN usuarios d ON d.id = f.dono_id
      WHERE f.id = $1
        AND (f.dono_id = $2 OR EXISTS (SELECT 1 FROM formulario_compartilhamentos c WHERE c.formulario_id = f.id AND c.usuario_id = $2))`,
    [id, usuario.id]
  );
  return f || null;
}

async function listar(usuario) {
  const { rows } = await db.query(
    `SELECT f.id, f.titulo, f.token, f.aceitando, f.exige_login, f.atualizado_em, f.dono_id, d.nome AS dono_nome,
            f.pesquisa_atual, f.concluido_em, (f.dono_id = $1) AS sou_dono,
            (SELECT COUNT(*) FROM formulario_respostas r WHERE r.formulario_id = f.id AND r.pesquisa = f.pesquisa_atual)::int AS qtd_respostas,
            (SELECT MAX(criada_em) FROM formulario_respostas r WHERE r.formulario_id = f.id AND r.pesquisa = f.pesquisa_atual) AS ultima_resposta
       FROM formularios f JOIN usuarios d ON d.id = f.dono_id
      WHERE f.dono_id = $1 OR EXISTS (SELECT 1 FROM formulario_compartilhamentos c WHERE c.formulario_id = f.id AND c.usuario_id = $1)
      ORDER BY f.atualizado_em DESC`,
    [usuario.id]
  );
  return rows;
}

async function criar(usuario) {
  const campos = [{ id: novoIdCampo(), tipo: 'multipla', titulo: 'Pergunta sem título', descricao: '', obrigatorio: false, opcoes: ['Opção 1'] }];
  const { rows: [f] } = await db.query(
    `INSERT INTO formularios (dono_id, titulo, token, campos) VALUES ($1, 'Formulário sem título', $2, $3) RETURNING id`,
    [usuario.id, novoToken(), JSON.stringify(campos)]
  );
  return f.id;
}

async function idsImagens(formularioId) {
  const { rows } = await db.query('SELECT id FROM formulario_imagens WHERE formulario_id = $1', [formularioId]);
  return rows.map((r) => r.id);
}

// Apaga imagens que não estão mais em uso (nem banner nem bloco). Só as com mais de 1 hora, para não
// apagar uma imagem recém-enviada cujo bloco ainda não foi salvo.
async function limparImagens(formularioId) {
  const { rows: [f] } = await db.query('SELECT campos, banner_id FROM formularios WHERE id = $1', [formularioId]);
  if (!f) return;
  const usadas = new Set(f.campos.filter((c) => c.tipo === 'imagem' && c.imagemId).map((c) => c.imagemId));
  if (f.banner_id) usadas.add(f.banner_id);
  const { rows } = await db.query(
    `SELECT id, arquivo FROM formulario_imagens WHERE formulario_id = $1 AND criado_em < now() - interval '1 hour'`, [formularioId]
  );
  for (const img of rows.filter((r) => !usadas.has(r.id))) {
    await db.query('DELETE FROM formulario_imagens WHERE id = $1', [img.id]);
    fs.unlink(caminhoArquivo(img.arquivo), () => {});
  }
}

async function salvarDefinicao(formularioId, dados) {
  const titulo = str(dados.titulo, LIMITES.titulo) || 'Formulário sem título';
  const campos = normalizarCampos(dados.campos, await idsImagens(formularioId));
  await db.query(
    'UPDATE formularios SET titulo = $1, descricao = $2, campos = $3, atualizado_em = now() WHERE id = $4',
    [titulo, str(dados.descricao, LIMITES.descricao), JSON.stringify(campos), formularioId]
  );
  await limparImagens(formularioId);
  return campos;
}

// Grava uma imagem já validada (arquivo do multer) e devolve o id
async function gravarImagem(formularioId, arquivo) {
  const { rows: [img] } = await db.query(
    'INSERT INTO formulario_imagens (formulario_id, arquivo, mime, tamanho) VALUES ($1, $2, $3, $4) RETURNING id',
    [formularioId, require('path').basename(arquivo.path), arquivo.mimetype, arquivo.size]
  );
  arquivo.aproveitado = true;
  return img.id;
}

async function excluir(formularioId) {
  const { rows } = await db.query('SELECT arquivo FROM formulario_imagens WHERE formulario_id = $1', [formularioId]);
  await db.query('DELETE FROM formularios WHERE id = $1', [formularioId]);
  for (const r of rows) fs.unlink(caminhoArquivo(r.arquivo), () => {});
}

// Cópia com perguntas, configurações e imagens (sem respostas e sem compartilhamentos)
async function duplicar(usuario, f) {
  return db.transacao(async (client) => {
    const { rows: [novo] } = await client.query(
      `INSERT INTO formularios (dono_id, titulo, descricao, token, campos, exige_login, uma_resposta, aceitando, mensagem_final)
       VALUES ($1, $2, $3, $4, '[]', $5, $6, $7, $8) RETURNING id`,
      [usuario.id, `Cópia de ${f.titulo}`.slice(0, LIMITES.titulo), f.descricao, novoToken(), f.exige_login, f.uma_resposta, f.aceitando, f.mensagem_final]
    );
    const { rows: imgs } = await client.query('SELECT * FROM formulario_imagens WHERE formulario_id = $1', [f.id]);
    const mapa = {};
    for (const img of imgs) {
      const nome = crypto.randomBytes(16).toString('hex') + require('path').extname(img.arquivo);
      try { fs.copyFileSync(caminhoArquivo(img.arquivo), caminhoArquivo(nome)); } catch { continue; }
      const { rows: [n] } = await client.query(
        'INSERT INTO formulario_imagens (formulario_id, arquivo, mime, tamanho) VALUES ($1, $2, $3, $4) RETURNING id',
        [novo.id, nome, img.mime, img.tamanho]
      );
      mapa[img.id] = n.id;
    }
    const campos = f.campos.map((c) => (c.tipo === 'imagem' ? { ...c, imagemId: mapa[c.imagemId] || null } : c));
    await client.query('UPDATE formularios SET campos = $1, banner_id = $2 WHERE id = $3',
      [JSON.stringify(campos), mapa[f.banner_id] || null, novo.id]);
    return novo.id;
  });
}

// Texto de uma resposta para tabelas e planilha
function textoResposta(campo, valor) {
  if (valor === undefined || valor === null) return '';
  if (Array.isArray(valor)) return valor.join(', ');
  if (campo.tipo === 'nota' && Number.isInteger(valor)) {
    const t = rotulosNota(campo)[valor - 1];
    return t ? `${valor} – ${t}` : String(valor);
  }
  if (campo.tipo === 'data' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor.split('-').reverse().join('/');
  if (typeof valor === 'number') return valor.toLocaleString('pt-BR');
  return String(valor);
}

// Resumo por pergunta a partir de todas as respostas
function resumir(campos, respostas) {
  const total = respostas.length;
  return campos.filter((c) => TIPOS[c.tipo] && TIPOS[c.tipo].resposta).map((c) => {
    const valores = respostas.map((r) => r.respostas[c.id]).filter((v) => v !== undefined && v !== null && !(Array.isArray(v) && !v.length));
    const r = { campo: c, total, responderam: valores.length };
    if (TIPOS[c.tipo].opcoes) {
      const contagem = new Map(c.opcoes.map((o) => [o, 0]));
      for (const v of valores) for (const o of [].concat(v)) contagem.set(o, (contagem.get(o) || 0) + 1);
      r.linhas = [...contagem].map(([nome, qtd]) => ({ nome, qtd, pct: valores.length ? Math.round((qtd / valores.length) * 100) : 0, antiga: !c.opcoes.includes(nome) }));
    } else if (c.tipo === 'escala') {
      r.linhas = [];
      for (let n = c.min; n <= c.max; n++) {
        const qtd = valores.filter((v) => v === n).length;
        r.linhas.push({ nome: String(n), qtd, pct: valores.length ? Math.round((qtd / valores.length) * 100) : 0 });
      }
      r.media = valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : null;
    } else if (c.tipo === 'nota') {
      const rotulos = rotulosNota(c);
      r.notaMax = rotulos.length;
      // Notas acima da faixa atual (a pergunta tinha mais valores quando foi respondida) aparecem como antigas
      const ate = Math.max(rotulos.length, ...valores);
      r.linhas = [];
      for (let n = 1; n <= ate; n++) {
        const qtd = valores.filter((v) => v === n).length;
        if (n > rotulos.length && !qtd) continue;
        r.linhas.push({ nome: rotulos[n - 1] ? `${n} – ${rotulos[n - 1]}` : String(n), qtd, pct: valores.length ? Math.round((qtd / valores.length) * 100) : 0, antiga: n > rotulos.length });
      }
      r.soma = valores.reduce((a, b) => a + b, 0);
      // Soma das notas em proporção da nota máxima (para a média geral com perguntas de faixas diferentes)
      r.somaProporcao = valores.reduce((a, b) => a + b / rotulos.length, 0);
      r.media = valores.length ? r.soma / valores.length : null;
      r.rotuloMedia = r.media === null ? null : rotuloNota(rotulos, r.media);
    } else if (c.tipo === 'numero') {
      r.media = valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : null;
      r.min = valores.length ? Math.min(...valores) : null;
      r.max = valores.length ? Math.max(...valores) : null;
    } else {
      r.ultimas = valores.slice(-10).reverse().map((v) => textoResposta(c, v));
    }
    return r;
  });
}

// Notas do formulário: média de cada pergunta do tipo nota e a média geral, que junta todas as notas
// dadas em todas essas perguntas. null quando o formulário não tem pergunta do tipo nota.
// Se todas as perguntas de nota têm a mesma faixa (ex.: 1 a 5), a média geral fica nessa faixa ("4,2 de 5").
// Com faixas diferentes (ex.: uma de 1 a 5 e outra de 1 a 10), cada nota conta em proporção da nota máxima
// e a média geral sai em % ("84% da nota máxima").
function resumirNotas(resumo) {
  const perguntas = resumo.filter((r) => r.campo.tipo === 'nota');
  if (!perguntas.length) return null;
  const qtd = perguntas.reduce((a, r) => a + r.responderam, 0);
  const faixas = [...new Set(perguntas.map((r) => r.notaMax))];
  const mesmaFaixa = faixas.length === 1;
  const geral = { qtd, mesmaFaixa, notaMax: mesmaFaixa ? faixas[0] : null, media: null, rotuloMedia: null, pct: null };
  if (qtd) {
    geral.pct = Math.round((perguntas.reduce((a, r) => a + r.somaProporcao, 0) / qtd) * 100);
    if (mesmaFaixa) {
      geral.media = perguntas.reduce((a, r) => a + r.soma, 0) / qtd;
      geral.rotuloMedia = rotuloNota(rotulosNota(perguntas[0].campo), geral.media);
    }
  }
  geral.perguntas = perguntas.map((r) => ({
    titulo: r.campo.titulo || 'Pergunta sem título', media: r.media, notaMax: r.notaMax, rotuloMedia: r.rotuloMedia, responderam: r.responderam,
  }));
  return geral;
}

// ---------- Indicadores por tópico ----------
// Cada pergunta de nota pode ter um tópico; o indicador do tópico é a MÉDIA DAS MÉDIAS das perguntas dele (cada
// pergunta pesa igual; pergunta sem nota no recorte fica de fora). A classificação usa a nota levada para a escala
// de 1 a 5 (média ÷ nota máxima × 5): 4,50 a 5,00 Excelente; 4,00 a 4,49 Bom; 3,00 a 3,99 Atenção; abaixo de 3,00 Crítico.
const CLASSIFICACOES = [
  { min: 4.5, chave: 'excelente', nome: 'Excelente', icone: 'verified' },
  { min: 4, chave: 'bom', nome: 'Bom', icone: 'thumb_up' },
  { min: 3, chave: 'atencao', nome: 'Atenção', icone: 'warning' },
  { min: -Infinity, chave: 'critico', nome: 'Crítico', icone: 'error' },
];
// Classifica pelo valor com 2 casas (o mesmo que aparece na tela: 4,495 mostra "4,50" e é Excelente).
const classificar = (nota5) => {
  if (nota5 === null || nota5 === undefined || !Number.isFinite(nota5)) return null;
  const v = Math.round(nota5 * 100) / 100;
  return CLASSIFICACOES.find((c) => v >= c.min);
};
const chaveTopico = (t) => String(t || '').trim().toLowerCase();

// Tópicos do formulário, na ordem em que aparecem: [{ chave, nome, campos: [pergunta de nota] }]
function topicosDe(campos) {
  const mapa = new Map();
  for (const c of campos) {
    if (c.tipo !== 'nota' || !chaveTopico(c.topico)) continue;
    const k = chaveTopico(c.topico);
    if (!mapa.has(k)) mapa.set(k, { chave: k, nome: c.topico.trim(), campos: [] });
    mapa.get(k).campos.push(c);
  }
  return [...mapa.values()];
}

// Valor de cada tópico num conjunto de respostas: { [chave]: { media, notaMax, pct, nota5, classe, perguntas } }
function valoresTopicos(topicos, respostas) {
  const out = {};
  for (const t of topicos) {
    const medias = [];
    for (const c of t.campos) {
      const max = rotulosNota(c).length;
      const vals = respostas.map((r) => r.respostas[c.id]).filter((v) => Number.isInteger(v) && v >= 1);
      if (vals.length) medias.push({ media: vals.reduce((a, b) => a + b, 0) / vals.length, max });
    }
    if (!medias.length) { out[t.chave] = { media: null, pct: null, nota5: null, classe: null, perguntas: 0 }; continue; }
    const faixas = [...new Set(medias.map((m) => m.max))];
    const prop = medias.reduce((a, m) => a + m.media / m.max, 0) / medias.length;
    const nota5 = prop * 5;
    out[t.chave] = {
      media: faixas.length === 1 ? medias.reduce((a, m) => a + m.media, 0) / medias.length : null,
      notaMax: faixas.length === 1 ? faixas[0] : null,
      pct: Math.round(prop * 100), nota5, classe: classificar(nota5), perguntas: medias.length,
    };
  }
  return out;
}

// Indicadores do resumo. separar: 'equipe' (equipe principal de quem respondeu, só com login obrigatório) ou o id
// de uma pergunta de múltipla escolha / lista suspensa (ex.: "Departamento"). null quando não há tópicos.
function resumirTopicos(campos, respostas, { separar = null, exigeLogin = false } = {}) {
  const topicos = topicosDe(campos);
  if (!topicos.length) return null;
  const opcoesSeparar = [];
  if (exigeLogin) opcoesSeparar.push({ valor: 'equipe', nome: 'Equipe de quem respondeu' });
  for (const c of campos) if (c.tipo === 'multipla' || c.tipo === 'lista') opcoesSeparar.push({ valor: c.id, nome: c.titulo || 'Pergunta sem título' });
  const escolhido = opcoesSeparar.find((o) => o.valor === separar) || null;
  const geral = valoresTopicos(topicos, respostas);
  let grupos = null;
  if (escolhido) {
    const porGrupo = new Map();
    const campo = campos.find((c) => c.id === escolhido.valor);
    for (const r of respostas) {
      const nome = escolhido.valor === 'equipe' ? (r.usuario_equipe || 'Sem equipe') : (r.respostas[campo.id] || 'Sem resposta');
      if (!porGrupo.has(nome)) porGrupo.set(nome, []);
      porGrupo.get(nome).push(r);
    }
    grupos = [...porGrupo].map(([nome, lista]) => ({ nome, respostas: lista.length, valores: valoresTopicos(topicos, lista) }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }
  return {
    topicos: topicos.map((t) => ({ chave: t.chave, nome: t.nome, perguntas: t.campos.map((c) => c.titulo || 'Pergunta sem título') })),
    geral, grupos, opcoesSeparar, separar: escolhido ? escolhido.valor : null, separarNome: escolhido ? escolhido.nome : null,
    classificacoes: CLASSIFICACOES,
  };
}

// Respostas por dia de uma pesquisa (30 dias até hoje, ou até a conclusão; fuso de São Paulo) para o gráfico do resumo
async function porDia(formularioId, pesquisa = 1, ate = null) {
  const { rows } = await db.query(
    `WITH fim AS (SELECT (COALESCE($3::timestamptz, now()) AT TIME ZONE 'America/Sao_Paulo')::date AS dia)
     SELECT to_char(d, 'YYYY-MM-DD') AS dia, to_char(d, 'DD/MM') AS rotulo,
            (SELECT COUNT(*) FROM formulario_respostas r
              WHERE r.formulario_id = $1 AND r.pesquisa = $2 AND (r.criada_em AT TIME ZONE 'America/Sao_Paulo')::date = d)::int AS respostas
       FROM fim, generate_series(fim.dia - 29, fim.dia, interval '1 day') d`,
    [formularioId, pesquisa, ate]
  );
  return rows;
}

// ---------- Pesquisas (concluir, reabrir e evolução) ----------
// Um formulário passa por pesquisas numeradas (1, 2, 3...). "Concluir" fotografa o resultado da pesquisa atual em
// formulario_pesquisas e para de aceitar respostas; "Reabrir para nova pesquisa" começa a próxima, contando do zero.
// As respostas antigas continuam guardadas (formulario_respostas.pesquisa) e o resultado fica na aba Evolução.

// Fotografia do resultado: o que a aba Evolução compara. prop = nota em proporção da nota máxima (0 a 1), o que deixa
// comparar perguntas e pesquisas com faixas diferentes; media/notaMax ficam para mostrar na faixa da pergunta.
function fotografar(campos, respostas) {
  const resumo = resumir(campos, respostas);
  const notas = resumo.filter((r) => r.campo.tipo === 'nota');
  const qtd = notas.reduce((a, r) => a + r.responderam, 0);
  const faixas = [...new Set(notas.map((r) => r.notaMax))];
  const topicos = topicosDe(campos);
  const valores = valoresTopicos(topicos, respostas);
  return {
    versao: 1,
    respostas: respostas.length,
    geral: notas.length ? {
      prop: qtd ? notas.reduce((a, r) => a + r.somaProporcao, 0) / qtd : null,
      media: qtd && faixas.length === 1 ? notas.reduce((a, r) => a + r.soma, 0) / qtd : null,
      notaMax: faixas.length === 1 ? faixas[0] : null,
      qtd,
    } : null,
    topicos: topicos.map((t) => {
      const v = valores[t.chave];
      return { chave: t.chave, nome: t.nome, prop: v.nota5 === null ? null : v.nota5 / 5, media: v.media, notaMax: v.notaMax || null, perguntas: t.campos.length };
    }),
    perguntas: notas.map((r) => ({
      id: r.campo.id, titulo: r.campo.titulo || 'Pergunta sem título', topico: r.campo.topico || null,
      prop: r.media === null ? null : r.media / r.notaMax, media: r.media, notaMax: r.notaMax, responderam: r.responderam,
    })),
  };
}

async function listarPesquisas(formularioId) {
  const { rows } = await db.query(
    `SELECT p.numero, p.iniciada_em, p.concluida_em, p.respostas, p.resultado, u.nome AS concluida_por_nome
       FROM formulario_pesquisas p LEFT JOIN usuarios u ON u.id = p.concluida_por
      WHERE p.formulario_id = $1 ORDER BY p.numero`,
    [formularioId]
  );
  return rows;
}

// Conclui a pesquisa atual: fotografa o resultado e para de aceitar respostas. Trava o formulário (FOR UPDATE) para
// que uma resposta chegando ao mesmo tempo não fique de fora da fotografia (o envio público espera a trava).
// Devolve { erro } ou { numero, respostas }.
async function concluir(usuario, formularioId) {
  return db.transacao(async (client) => {
    const { rows: [f] } = await client.query('SELECT * FROM formularios WHERE id = $1 FOR UPDATE', [formularioId]);
    if (!f) return { erro: 'Formulário não encontrado.' };
    if (f.concluido_em) return { erro: `A pesquisa ${f.pesquisa_atual} já está concluída.` };
    const { rows: respostas } = await client.query(
      'SELECT respostas FROM formulario_respostas WHERE formulario_id = $1 AND pesquisa = $2', [f.id, f.pesquisa_atual]
    );
    if (!respostas.length) return { erro: 'A pesquisa ainda não tem respostas: não há resultado para guardar.' };
    const resultado = fotografar(f.campos, respostas);
    await client.query(
      `INSERT INTO formulario_pesquisas (formulario_id, numero, iniciada_em, concluida_por, respostas, resultado)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [f.id, f.pesquisa_atual, f.pesquisa_iniciada_em || f.criado_em, usuario.id, respostas.length, JSON.stringify(resultado)]
    );
    await client.query('UPDATE formularios SET concluido_em = now(), aceitando = FALSE, atualizado_em = now() WHERE id = $1', [f.id]);
    return { numero: f.pesquisa_atual, respostas: respostas.length };
  });
}

// Começa a próxima pesquisa do zero e volta a aceitar respostas. Devolve { erro } ou { numero }.
async function reabrir(formularioId) {
  const { rows: [f] } = await db.query(
    `UPDATE formularios SET pesquisa_atual = pesquisa_atual + 1, pesquisa_iniciada_em = now(), concluido_em = NULL,
            aceitando = TRUE, atualizado_em = now()
      WHERE id = $1 AND concluido_em IS NOT NULL RETURNING pesquisa_atual`,
    [formularioId]
  );
  return f ? { numero: f.pesquisa_atual } : { erro: 'Conclua a pesquisa atual antes de começar uma nova.' };
}

// Monta a aba Evolução a partir das pesquisas concluídas (em ordem).
// Itens comparados: 'geral' (média geral das notas), 't:<tópico>' e 'p:<id da pergunta>'.
// Escala: se todas as perguntas de nota de todas as pesquisas têm a mesma faixa (ex.: 1 a 5), os valores saem nela
// (a média); senão, em % da nota máxima. ver = item do gráfico; a/b = pesquisas comparadas (padrão: penúltima × última).
function montarEvolucao(pesquisas, { ver = 'geral', a = null, b = null } = {}) {
  const faixas = new Set();
  for (const p of pesquisas) for (const q of p.resultado.perguntas || []) faixas.add(q.notaMax);
  const notaMax = faixas.size === 1 ? [...faixas][0] : null;
  const escala = notaMax || 100;
  const valor = (x) => (x && x.prop !== null && x.prop !== undefined ? x.prop * escala : null);
  const classe = (x) => (x && x.prop !== null && x.prop !== undefined ? classificar(x.prop * 5) : null);

  // Itens: na ordem da pesquisa mais recente; os que só existiam nas antigas vão depois
  const itens = new Map();
  const add = (chave, tipo, nome) => { if (!itens.has(chave)) itens.set(chave, { chave, tipo, nome }); };
  for (const p of [...pesquisas].reverse()) {
    if (p.resultado.geral) add('geral', 'geral', 'Média geral das notas');
    for (const t of p.resultado.topicos || []) add('t:' + t.chave, 'topico', t.nome);
    for (const q of p.resultado.perguntas || []) add('p:' + q.id, 'pergunta', q.titulo);
  }
  const ordem = { geral: 0, topico: 1, pergunta: 2 };
  const lista = [...itens.values()].sort((x, y) => ordem[x.tipo] - ordem[y.tipo]);
  const dado = (p, chave) => {
    const r = p.resultado;
    if (chave === 'geral') return r.geral;
    if (chave.startsWith('t:')) return (r.topicos || []).find((t) => 't:' + t.chave === chave) || null;
    return (r.perguntas || []).find((q) => 'p:' + q.id === chave) || null;
  };
  // Tabela: valor de cada item em cada pesquisa e a variação da penúltima para a última que têm valor
  for (const it of lista) {
    it.valores = pesquisas.map((p) => valor(dado(p, it.chave)));
    it.classes = pesquisas.map((p) => classe(dado(p, it.chave)));
    const comValor = it.valores.map((v, i) => [v, i]).filter(([v]) => v !== null);
    it.variacao = comValor.length >= 2 ? comValor[comValor.length - 1][0] - comValor[comValor.length - 2][0] : null;
  }

  const numeros = pesquisas.map((p) => p.numero);
  const nb = numeros.includes(b) ? b : numeros[numeros.length - 1];
  const na = numeros.includes(a) && a !== nb ? a : [...numeros].reverse().find((n) => n !== nb) ?? null;
  const pa = pesquisas.find((p) => p.numero === na) || null;
  const pb = pesquisas.find((p) => p.numero === nb) || null;
  const comparativo = pa && pb ? lista.map((it) => {
    const va = valor(dado(pa, it.chave));
    const vb = valor(dado(pb, it.chave));
    return { ...it, a: va, b: vb, classeB: classe(dado(pb, it.chave)), dif: va !== null && vb !== null ? vb - va : null };
  }).filter((c) => c.a !== null || c.b !== null) : null;

  const escolhido = lista.find((it) => it.chave === ver) || lista[0] || null;
  return {
    notaMax, escala, itens: lista, comparativo, a: na, b: nb,
    ver: escolhido ? escolhido.chave : null, verNome: escolhido ? escolhido.nome : null,
    serie: escolhido ? pesquisas.map((p, i) => ({ numero: p.numero, concluida_em: p.concluida_em, valor: escolhido.valores[i] })) : [],
  };
}

function linkPublico(req, token, pasta = 'f') {
  const base = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  return `${base}/${pasta}/${token}`;
}

module.exports = {
  TIPOS, LIMITES, NOTAS, rotulosNota, normalizarCampos, lerRespostas, carregar, listar, criar, salvarDefinicao, gravarImagem, idsImagens,
  limparImagens, excluir, duplicar, textoResposta, resumir, resumirNotas, resumirTopicos, classificar, porDia, linkPublico, novoToken,
  fotografar, listarPesquisas, concluir, reabrir, montarEvolucao,
};
