// Apresentações (/apresentacoes): gera um .pptx com as demandas do filtro, no visual do modelo escolhido.
// Etapas: analisar() o modelo (uma vez, na importação) -> dados() das demandas -> planejar() os slides (usado também na
// prévia da tela, sem abrir o arquivo) -> gerar() o .pptx a partir do plano.
// O padrão Mais Internet (sem modelo importado) tem plano e montagem próprios: apresentacao-mais.js.
// Dois jeitos de aproveitar um modelo importado:
// - sem marcadores: o sistema monta a capa, o resumo, os gráficos e a lista sobre os slides/layouts escolhidos (config);
// - com marcadores {{...}} de conteúdo: os slides do modelo mandam, na ordem deles (config é ignorada).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../db');
const { fmtData, fmtDataHora, prioridade, hoje, temFuncao } = require('../helpers');
const { listarDemandas, contarDemandas, DIAS_A_VENCER } = require('./demandas');
const { DIR, caminhoArquivo } = require('./anexos');
const X = require('./pptx');
const { PT, escala, corta, quebrar, caber, paginar, grupos, plural, tempo } = require('./apresentacao-texto');
const { modeloPadrao, modeloExemplo } = require('./apresentacao-padrao');
const mais = require('./apresentacao-mais');
const P = require('./apresentacao-painel');

const MAX_DEMANDAS = 3000; // nos números e gráficos
const MAX_LISTA = 300; // nas tabelas
const MAX_FICHAS = 60; // um slide por demanda
const RODAPES = [10, 15, 20, 25]; // % que dá para reservar no pé dos slides de um modelo importado
const VERSAO_ANALISE = 2; // mude quando analisar() passar a guardar outra coisa: os modelos são lidos de novo

const AGRUPAR = {
  situacao: 'Situação', atendente: 'Atendente', tipo: 'Tipo de solicitação', solicitante: 'Solicitante', equipe: 'Equipe', nenhum: 'Não separar',
};
const GRAFICOS = {
  situacao: 'Por situação', atendente: 'Por atendente', tipo: 'Por tipo de solicitação', equipesolicitante: 'Por equipe que pediu', entrega: 'Por entrega',
};
const MARCAS_GERAIS = {
  titulo: 'Título da apresentação', periodo: 'Período do filtro', equipe: 'Equipe', atendente: 'Atendente do filtro (ou Todos)', filtros: 'Todos os filtros usados', data: 'Data em que foi gerada', autor: 'Quem gerou',
  total: 'Demandas no filtro', encerradas: 'Encerradas', em_aberto: 'Em aberto', vencidas: 'Em aberto com prazo vencido', atrasadas: 'Entregues em atraso', no_prazo: '% entregue no prazo', tempo_medio: 'Tempo médio até encerrar',
};
const MARCAS_BLOCO = {
  resumo: 'Cartões com os números', lista: 'Tabela das demandas (cria quantos slides precisar)', grupo: 'Nome do grupo da tabela (com {{lista}})',
  ...Object.fromEntries(Object.entries(GRAFICOS).map(([k, v]) => [`grafico.${k === 'equipesolicitante' ? 'equipe_solicitante' : k}`, `Gráfico ${v.toLowerCase()}`])),
};
const MARCAS_DEMANDA = {
  numero: 'Número', titulo: 'Título', descricao: 'Descrição', solicitante: 'Solicitante', equipe_solicitante: 'Equipe que pediu', equipe: 'Equipe que atende', atendente: 'Atendente', situacao: 'Situação', entrega: 'No prazo, em atraso...',
  prioridade: 'Prioridade', tipo: 'Tipo de solicitação', categoria: 'Categoria', abertura: 'Data de abertura', prazo: 'Prazo', encerramento: 'Data de encerramento', andamento: 'Último andamento',
};
const semSub = (o) => new Set(Object.keys(o).map((k) => k.replace(/_/g, '')));
const GERAIS = semSub(MARCAS_GERAIS);
const DA_DEMANDA = new Set([...semSub(MARCAS_DEMANDA)].map((k) => `demanda.${k}`));
const ehGrafico = (m) => m.startsWith('grafico.') && !!GRAFICOS[m.slice(8)];
const ehBloco = (m) => m === 'resumo' || m === 'lista' || ehGrafico(m);
const norm = (m) => m.replace(/_/g, '');
const marcas = (t) => X.marcasDe(t).map(norm);

// ---------- Leitura do modelo ----------

const textoDoSlide = (doc) => X.tags(doc, 'a', 'p').map((p) => X.tags(p, 'a', 't').map((t) => t.textContent).join('')).join('\n');
function tamanhoTexto(no) {
  return Math.max(0, ...X.tags(no, 'a', 'rPr').map((r) => Number(r.getAttribute('sz')) || 0)) / 100;
}
const ehTitulo = (s) => s.ph && /^(title|ctrTitle)$/.test(s.ph.tipo);
const ehRodape = (s, x) => (s.ph && ['dt', 'ftr', 'sldNum'].includes(s.ph.tipo)) || (s.rect && s.rect.y > x.A * 0.86);

// Título do slide: o espaço reservado de título ou, sem ele, o maior texto
function acharTitulo(x, lista) {
  const t = lista.find(ehTitulo);
  if (t) return t;
  return lista.filter((s) => s.nome === 'sp' && s.texto && !ehRodape(s, x)).sort((a, b) => tamanhoTexto(b.no) - tamanhoTexto(a.no))[0] || null;
}

// Área do título e do conteúdo num slide ou layout do modelo
function geometria(x, base) {
  const layout = base.slide ? x.layoutDe(base.slide) : x.layouts.find((l) => l.parte === base.layout);
  const doLayout = X.formas(x.xml(layout.parte));
  const lista = base.slide ? X.formas(x.xml(base.slide)) : doLayout;
  const { L, A } = x;
  const daBase = base.slide ? [...lista, ...doLayout] : doLayout;
  const doMestre = X.formas(x.xml(layout.mestre));
  const t = base.slide ? acharTitulo(x, lista) : lista.find(ehTitulo);
  const herda = t && t.ph ? x.herdado(layout, t.ph) : null;
  let rect = t && !t.noGrupo ? t.rect || (herda && herda.rect) : null;
  const sz = (base.slide && t && tamanhoTexto(t.no)) || (herda && herda.sz) || 32;
  // Título no meio do slide (layout de capa ou de seção) não serve para conteúdo: vai para o alto
  const manual = !rect || rect.y + rect.h > A * 0.42 || rect.w < L * 0.35;
  if (manual) rect = { x: L * 0.05, y: A * 0.05, w: L * 0.9, h: A * 0.13 };
  const rodapes = [...doLayout, ...doMestre].filter((s) => s.ph && ['dt', 'ftr', 'sldNum'].includes(s.ph.tipo) && s.rect && s.rect.y > A * 0.8).map((s) => s.rect.y);
  // Logo, selos e faixas do pé do slide (formas e imagens sem texto que só ocupam a parte de baixo) ficam livres
  const enfeites = [...daBase, ...doMestre].filter((s) => !s.ph && !s.noGrupo && !s.texto && ['pic', 'sp', 'grpSp'].includes(s.nome) && s.rect && s.rect.y > A * 0.7 && s.rect.y + s.rect.h > A * 0.85).map((s) => s.rect.y);
  const fundo = Math.min(A * 0.94, ...rodapes, ...enfeites) - A * 0.01;
  const esq = Math.min(Math.max(rect.x, L * 0.03), L * 0.2);
  let area = { x: esq, y: rect.y + rect.h + A * 0.03, w: L - 2 * esq, h: 0 };
  area.h = fundo - area.y;
  // O corpo do layout "Título e conteúdo" é a área que quem desenhou o modelo reservou
  const corpo = manual ? null : doLayout.filter((s) => s.ph && ['obj', 'body'].includes(s.ph.tipo)).map((s) => s.rect || x.herdado(layout, s.ph).rect)
    .find((r) => r && r.w > L * 0.5 && r.h > A * 0.4 && r.y >= rect.y + rect.h * 0.5);
  if (corpo) area = { ...corpo, h: Math.min(corpo.h, Math.min(A * 0.96, ...enfeites) - corpo.y) };
  return { titulo: { ...rect, sz, manual }, area };
}

function analisar(buffer) {
  const x = new X.Pptx(buffer);
  if (x.slides.length > 200) throw X.erroModelo('O modelo tem mais de 200 slides. Deixe só os slides que servem de modelo.');
  const bases = {};
  const desconhecidas = new Set();
  const slides = x.slides.map((parte, i) => {
    const doc = x.xml(parte);
    const lista = X.formas(doc);
    const layout = x.layoutDe(parte);
    bases[`slide:${i + 1}`] = geometria(x, { slide: parte });
    const todas = marcas(textoDoSlide(doc));
    todas.filter((m) => !GERAIS.has(m) && !DA_DEMANDA.has(m) && !ehBloco(m) && m !== 'grupo').forEach((m) => desconhecidas.add(m));
    const blocos = lista.filter((s) => s.nome === 'sp').map((s) => ({ s, m: marcas(s.texto).find(ehBloco) })).filter((b) => b.m)
      .map((b) => ({ marca: b.m, rect: b.s.rect || (b.s.ph && x.herdado(layout, b.s.ph).rect) || bases[`slide:${i + 1}`].area }));
    // Linha de tabela com marcadores da demanda: repete por demanda, quantas couberem no slide
    let linha = null;
    let naTabela = [];
    for (const f of lista.filter((s) => s.nome === 'graphicFrame')) {
      const trs = X.tags(f.no, 'a', 'tr');
      const tr = trs.find((l) => marcas(textoDoSlide(l)).some((m) => DA_DEMANDA.has(m)));
      if (!tr || linha) continue;
      naTabela = marcas(textoDoSlide(tr));
      const h = Math.max(1, Number(tr.getAttribute('h')) || 370840);
      const outras = trs.filter((l) => l !== tr).reduce((a, l) => a + (Number(l.getAttribute('h')) || 0), 0);
      const larguras = X.tags(f.no, 'a', 'gridCol').map((g) => Number(g.getAttribute('w')) || 0);
      // Espaço para as linhas e o que cada célula tem, para calcular a altura de cada demanda (títulos longos quebram)
      linha = { h, espaco: x.A * 0.95 - ((f.rect && f.rect.y) || 0) - outras, celulas: X.filhos(tr, 'tc').map((c, k) => ({ w: larguras[k] || x.L / 4, pt: tamanhoTexto(c) || 18, texto: textoDoSlide(c) })) };
    }
    const ficha = todas.filter((m) => DA_DEMANDA.has(m)).length > naTabela.filter((m) => DA_DEMANDA.has(m)).length;
    const t = acharTitulo(x, lista);
    const cheio = lista.some((s) => s.rect && !s.texto && ['pic', 'sp'].includes(s.nome) && s.rect.w * s.rect.h > x.L * x.A * 0.85);
    // Institucional: missão, valores..., ou uma arte que ocupa o slide todo, sem texto por cima
    const descr = X.tags(doc, 'p', 'cNvPr').map((c) => c.getAttribute('descr') || '').join(' ');
    const institucional = /miss[aã]o|nossos valores|vis[aã]o e valores|\bchaves\b/i.test(`${textoDoSlide(doc)} ${descr}`);
    const nome = (t ? t.texto : '').replace(/\s+/g, ' ') || (cheio ? descr.trim().replace(/\s+/g, ' ') : '');
    return { institucional, arte: cheio && !textoDoSlide(doc).trim(), n: i + 1, titulo: nome.slice(0, 80), marcas: [...new Set(todas)], blocos, linha, ficha, cheio, layout: layout.parte };
  });
  const layouts = x.layouts.map((l) => {
    const el = x.xml(l.parte).documentElement;
    const nome = X.tag(el, 'p', 'cSld').getAttribute('name') || 'Sem nome';
    bases[`layout:${l.parte}`] = geometria(x, { layout: l.parte });
    return { parte: l.parte, mestre: l.mestre, nome: nome.slice(0, 80), tipo: el.getAttribute('type') || '', titulo: X.formas(x.xml(l.parte)).some(ehTitulo) };
  });
  const marcados = slides.some((s) => s.blocos.length || s.linha || s.ficha);
  const mestre = slides.length ? layouts.find((l) => l.parte === (slides[1] || slides[0]).layout) : null;
  const mesmos = layouts.filter((l) => !mestre || l.mestre === mestre.mestre);
  const escolher = (...testes) => { for (const lista of [mesmos, layouts]) for (const t of testes) { const l = lista.find(t); if (l) return `layout:${l.parte}`; } return `layout:${layouts[0].parte}`; };
  const ultimo = slides[slides.length - 1];
  // Slide com fundo de imagem para o conteúdo: um com texto de exemplo; sem nenhum, a única arte sem texto (o fundo puro)
  const miolo = slides.slice(1).filter((s) => !s.institucional);
  const artes = miolo.filter((s) => s.arte);
  const doConteudo = miolo.find((s) => s.cheio && !s.arte) || (artes.length === 1 ? artes[0] : null);
  const sugestao = {
    capa: slides.length ? 'slide:1' : escolher((l) => l.tipo === 'title', (l) => l.titulo),
    conteudo: doConteudo ? `slide:${doConteudo.n}`
      : escolher((l) => l.tipo === 'obj' && l.titulo && !bases[`layout:${l.parte}`].titulo.manual, (l) => l.tipo === 'titleOnly', (l) => l.titulo && l.tipo !== 'title' && !bases[`layout:${l.parte}`].titulo.manual, (l) => l.titulo),
    fim: slides.length >= 3 && /obrigad|d[uú]vida|contato|pergunta|at[eé] (a|breve)/i.test(textoDoSlide(x.xml(x.slides[x.slides.length - 1]))) ? `slide:${ultimo.n}` : '',
  };
  // Entram como estão, depois da capa
  sugestao.fixos = slides.filter((s) => s.n > 1 && (s.institucional || s.arte) && ![sugestao.conteudo, sugestao.fim].includes(`slide:${s.n}`)).map((s) => s.n);
  return { versao: VERSAO_ANALISE, L: x.L, A: x.A, slides, layouts, bases, marcados, desconhecidas: [...desconhecidas].slice(0, 10), sugestao };
}

// Config válida para o modelo (o que não existir nele volta à sugestão)
function lerConfig(analise, c = {}) {
  const ok = (v) => typeof v === 'string' && Object.prototype.hasOwnProperty.call(analise.bases, v);
  return {
    capa: ok(c.capa) ? c.capa : analise.sugestao.capa,
    conteudo: ok(c.conteudo) ? c.conteudo : analise.sugestao.conteudo,
    fim: c.fim === '' ? '' : ok(c.fim) && c.fim.startsWith('slide:') ? c.fim : analise.sugestao.fim,
    fixos: Array.isArray(c.fixos) ? c.fixos.map(Number).filter((n) => ok(`slide:${n}`)) : analise.sugestao.fixos,
    rodape: RODAPES.includes(Number(c.rodape)) ? Number(c.rodape) : 0, // % do pé do slide que fica livre (0 = automático)
  };
}

// ---------- Dados das demandas ----------

const diaLocal = (v) => (v ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(v)) : '');
function entrega(d, dataHoje) {
  if (!d.prazo) return 'Sem prazo';
  if (d.encerrada) return diaLocal(d.concluida_em || d.atualizada_em) <= d.prazo ? 'No prazo' : 'Em atraso';
  return d.prazo < dataHoje ? 'Vencida' : 'A vencer';
}
function contar(linhas, campo, max = 8) {
  const m = new Map();
  linhas.forEach((l) => m.set(l[campo], (m.get(l[campo]) || 0) + 1));
  const r = [...m].map(([nome, n]) => ({ nome, n })).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, 'pt-BR'));
  if (r.length <= max) return r;
  const resto = r.slice(max - 1);
  return [...r.slice(0, max - 1), { nome: `Outros (${resto.length})`, n: resto.reduce((a, i) => a + i.n, 0) }];
}

// Demandas do banco -> o que vai para os slides. contexto: { titulo, periodo, equipe, atendente, filtros, autor, total }
function preparar(rows, contexto, dataHoje = hoje()) {
  const linhas = rows.map((d) => ({
    id: d.id, numero: String(d.id), titulo: String(d.titulo || '').replace(/\s+/g, ' ').trim(), descricao: String(d.descricao || '').trim(), solicitante: d.solicitante_nome || '', equipesolicitante: d.solicitante_equipe || 'Sem equipe',
    equipe: d.equipe_nome || '', atendente: d.responsavel_nome || 'Sem atendente', situacao: d.status_nome || '', etapa: d.encerrada ? 2 : d.status_etapa === 'nao_iniciada' ? 0 : 1, encerrada: !!d.encerrada, entrega: entrega(d, dataHoje), prioridade: prioridade(d.peso).nome,
    tipo: d.categoria_nome || 'Sem tipo', categoria: d.subcategoria_nome || '', abertura: fmtData(d.criada_em), prazo: fmtData(d.prazo) || 'Sem prazo', encerramento: fmtData(d.concluida_em) || '–', andamento: '',
    dias: d.encerrada && d.concluida_em ? (new Date(d.concluida_em) - new Date(d.criada_em)) / 864e5 : null,
  }));
  const n = (f) => linhas.filter(f).length;
  const noPrazo = n((l) => l.entrega === 'No prazo');
  const atrasadas = n((l) => l.entrega === 'Em atraso');
  const tempos = linhas.filter((l) => l.dias !== null).map((l) => l.dias);
  const resumo = {
    total: contexto.total === undefined ? linhas.length : contexto.total, encerradas: n((l) => l.encerrada), emaberto: n((l) => !l.encerrada), vencidas: n((l) => l.entrega === 'Vencida'), atrasadas,
    noprazo: noPrazo + atrasadas ? `${Math.round((noPrazo / (noPrazo + atrasadas)) * 100)}%` : '–', tempomedio: tempo(tempos.length ? tempos.reduce((a, b) => a + b, 0) / tempos.length : null),
  };
  // Só para o padrão Mais Internet
  const limite = new Date(`${dataHoje}T12:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() + DIAS_A_VENCER);
  const ate = limite.toISOString().slice(0, 10);
  const distintos = (campo, sem) => new Set(linhas.map((l) => l[campo]).filter((v) => v !== sem)).size;
  const extras = {
    dias: DIAS_A_VENCER, noPrazo, avencer: rows.filter((d) => !d.encerrada && d.prazo && d.prazo >= dataHoje && d.prazo <= ate).length, semAtendente: n((l) => !l.encerrada && l.atendente === 'Sem atendente'),
    categorias: contar(linhas.filter((l) => l.categoria).map((l) => ({ c: `${l.tipo} › ${l.categoria}` })), 'c'), quantos: { tipo: distintos('tipo', 'Sem tipo'), equipesolicitante: distintos('equipesolicitante', 'Sem equipe') },
  };
  return { ...contexto, data: fmtData(new Date()), linhas, resumo, extras, graficos: Object.fromEntries(Object.keys(GRAFICOS).map((k) => [k, contar(linhas, k)])) };
}

// Busca as demandas do filtro (as mesmas regras e o mesmo recorte de equipes da lista Demandas da equipe)
async function dados(opcoesLista, contexto) {
  const total = await contarDemandas(opcoesLista);
  const rows = [];
  while (rows.length < Math.min(total, MAX_DEMANDAS)) {
    const pagina = await listarDemandas({ ...opcoesLista, limite: 500, offset: rows.length });
    rows.push(...pagina);
    if (pagina.length < 500) break;
  }
  return preparar(rows.slice(0, MAX_DEMANDAS), { ...contexto, total: rows.length, encontradas: total });
}

// Último andamento visível ao solicitante (nunca apontamento nem evento interno). Sem plano: o de todas (apresentação salva)
async function preencherAndamentos(d, plano) {
  const ids = !plano ? [...new Set([...d.linhas, ...d.pendentes.linhas].map((l) => l.id))] : [...new Set(plano.slides.flatMap((s) => (s.ficha !== undefined ? [d.linhas[s.ficha].id] : s.linhas && s.tipo !== 'pendentes' ? s.linhas.map((i) => d.linhas[i].id) : [])))];
  if (!ids.length) return;
  const { rows } = await db.query(
    `SELECT DISTINCT ON (demanda_id) demanda_id, texto, criado_em FROM eventos
      WHERE demanda_id = ANY($1::int[]) AND tipo = 'andamento' AND NOT interno AND COALESCE(trim(texto), '') <> '' ORDER BY demanda_id, criado_em DESC, id DESC`, [ids]);
  const m = new Map(rows.map((r) => [r.demanda_id, `${fmtData(r.criado_em)}: ${r.texto.trim()}`]));
  [...d.linhas, ...(plano ? [] : d.pendentes.linhas)].forEach((l) => { l.andamento = m.get(l.id) || ''; });
}

// ---------- Plano dos slides ----------

// Numa linha de tabela, os textos longos entram resumidos e sem quebras
const daTabela = (l) => ({ ...l, titulo: corta(l.titulo, 150), descricao: corta(l.descricao.replace(/\s+/g, ' '), 200), andamento: corta(l.andamento.replace(/\s+/g, ' '), 200) });

// opcoes: { agrupar, resumo, graficos, lista, fichas }. Devolve { slides: [{ base, tipo, titulo, ... }], avisos }
function planejar(a, configBruta, d, opcoes) {
  if (a.mais) return mais.planejar(d, { ...opcoes, agrupar: AGRUPAR[opcoes.agrupar] ? opcoes.agrupar : 'situacao' });
  const config = lerConfig(a, configBruta);
  const por = AGRUPAR[opcoes.agrupar] ? opcoes.agrupar : 'situacao';
  const slides = [];
  const avisos = [];
  if (d.encontradas > d.linhas.length) avisos.push(`O filtro trouxe ${d.encontradas} demandas: os números e gráficos usam as primeiras ${d.linhas.length}. Diminua o período para ter todas.`);
  let cortouLista = false;
  let cortouFichas = false;
  const emGrupos = (fazer) => {
    cortouLista = cortouLista || d.linhas.length > MAX_LISTA;
    for (const g of grupos(d, por, MAX_LISTA)) fazer(g, g.nome ? `${g.nome} (${g.indices.length})` : `Demandas (${g.indices.length})`);
  };
  const fichas = (fazer) => {
    cortouFichas = cortouFichas || d.linhas.length > MAX_FICHAS;
    const ordem = grupos(d, por, MAX_LISTA).flatMap((g) => g.indices).slice(0, MAX_FICHAS);
    ordem.forEach(fazer);
  };
  const parte = (i, n) => (n > 1 ? ` – ${i + 1} de ${n}` : '');

  if (a.marcados) {
    for (const s of a.slides) {
      const base = `slide:${s.n}`;
      const lista = s.blocos.find((b) => b.marca === 'lista');
      const comum = { base, tipo: 'modelo', titulo: s.titulo };
      if (lista) {
        emGrupos((g, nome) => {
          const t = paginar(g.indices, d, lista.rect, a, por);
          t.paginas.forEach((p, i) => slides.push({ ...comum, icone: 'table_rows', grupo: nome + parte(i, t.paginas.length), tabela: { ...t, paginas: undefined, alturas: p.alturas }, linhas: p.linhas }));
        });
      } else if (s.linha) {
        emGrupos((g, nome) => {
          const paginas = [];
          let usado = Infinity;
          for (const i of g.indices) {
            const v = valoresDemanda(daTabela(d.linhas[i]));
            const h = Math.max(s.linha.h, ...s.linha.celulas.map((c) => (quebrar(c.texto.replace(/\{\{([^{}]{1,60})\}\}/g, (m) => { const x = v[marcas(m)[0]]; return x === undefined ? m : x; }), c.w / PT - 14.4, c.pt).length * c.pt * 1.22 + 7.2) * PT));
            if (usado + h > s.linha.espaco) { paginas.push([]); usado = 0; }
            paginas[paginas.length - 1].push(i); usado += h;
          }
          paginas.forEach((linhas, i) => slides.push({ ...comum, icone: 'table_rows', grupo: nome + parte(i, paginas.length), linhas, repetir: true }));
        });
      } else if (s.ficha) {
        fichas((i) => slides.push({ ...comum, icone: 'description', ficha: i }));
      } else slides.push({ ...comum, icone: s.blocos.some((b) => b.marca === 'resumo') ? 'pin' : s.blocos.length ? 'bar_chart' : 'slideshow' });
    }
    if (a.slides.some((s) => (s.linha || s.blocos.some((b) => b.marca === 'lista')) && s.ficha)) avisos.push('Num slide com tabela, os marcadores da demanda fora da tabela ficam em branco.');
  } else {
    const c = { base: config.conteudo };
    const area = { ...a.bases[config.conteudo].area };
    if (config.rodape) area.h = Math.max(a.A * 0.2, Math.min(area.h, a.A * (1 - config.rodape / 100) - area.y));
    c.area = area;
    slides.push({ base: config.capa, tipo: 'capa', titulo: d.titulo, icone: 'slideshow' });
    config.fixos.forEach((n) => slides.push({ base: `slide:${n}`, tipo: 'fixo', titulo: a.slides[n - 1].titulo || `Slide ${n} do modelo`, icone: 'lock' }));
    if (opcoes.resumo) slides.push({ ...c, tipo: 'resumo', titulo: `Resumo: ${d.resumo.encerradas} de ${plural(d.resumo.total, 'demanda encerrada', 'demandas encerradas')}`, icone: 'pin' });
    if (opcoes.graficos) {
      const quais = Object.keys(GRAFICOS).filter((k) => d.graficos[k].length > 1);
      for (let i = 0; i < quais.length; i += 2) {
        const par = quais.slice(i, i + 2);
        const nome = par.map((k) => GRAFICOS[k].toLowerCase()).join(' e ');
        slides.push({ ...c, tipo: 'graficos', graficos: par, titulo: `Demandas ${nome}`, icone: 'bar_chart' });
      }
      // Os gráficos da tela Dashboards
      if (d.painel && d.painel.serie && d.painel.serie.entregues) slides.push({ ...c, tipo: 'painel', chaves: ['tendencia', 'prazo'], titulo: `Abertas e entregues em ${d.painel.serie.nome}`, icone: 'monitoring' });
      if (d.painel) P.paresDeQuebras(d.painel).forEach((chaves) => slides.push({ ...c, tipo: 'painel', chaves, titulo: P.tituloQuebras(chaves), icone: 'bar_chart' }));
      if (!quais.length) avisos.push('Gráficos: não há o que comparar nesse filtro (tudo cai no mesmo grupo).');
    }
    if (opcoes.lista) {
      emGrupos((g, nome) => {
        const t = paginar(g.indices, d, area, a, por);
        t.paginas.forEach((p, i) => slides.push({ ...c, tipo: 'lista', titulo: nome + parte(i, t.paginas.length), icone: 'table_rows', tabela: { ...t, paginas: undefined, alturas: p.alturas }, linhas: p.linhas }));
      });
    }
    if (opcoes.fichas) fichas((i) => slides.push({ ...c, tipo: 'ficha', ficha: i, titulo: `#${d.linhas[i].numero} ${d.linhas[i].titulo}`, icone: 'description' }));
    if (config.fim) slides.push({ base: config.fim, tipo: 'fim', titulo: a.slides[Number(config.fim.slice(6)) - 1].titulo || 'Encerramento', icone: 'waving_hand' });
  }
  if (cortouLista) avisos.push(`A lista mostra as primeiras ${MAX_LISTA} demandas (na ordem do prazo). Os números e gráficos contam todas.`);
  if (cortouFichas) avisos.push(`Um slide por demanda: só as primeiras ${MAX_FICHAS}.`);
  return { slides, avisos };
}

// ---------- Montagem do arquivo ----------

function valoresGerais(d) {
  return { titulo: d.titulo, periodo: d.periodo, equipe: d.equipe, atendente: d.atendente, filtros: d.filtros, data: d.data, autor: d.autor, ...d.resumo };
}
const valoresDemanda = (l) => Object.fromEntries([...DA_DEMANDA].map((k) => [k, l ? l[k.slice(8)] : '']));
// Os marcadores aceitam _ e sem _ (em_aberto = emaberto)
const comSub = (v) => new Proxy(v, { get: (o, k) => (typeof k === 'string' ? o[norm(k)] : undefined) });

function ajuste(texto, r, sz) {
  for (let s = sz; s > 14; s -= 2) if (quebrar(texto, r.w / PT - 8, s).length * s * 1.2 <= Math.max(r.h / PT, s * 1.25)) return s;
  return 14;
}

function cartoesResumo(d, r, cores) {
  const itens = [
    [String(d.resumo.total), 'Demandas'], [String(d.resumo.encerradas), 'Encerradas'], [String(d.resumo.emaberto), 'Em aberto'],
    [String(d.resumo.vencidas), 'Em aberto, prazo vencido'], [d.resumo.noprazo, 'Entregues no prazo'], [d.resumo.tempomedio, 'Tempo médio até encerrar'],
  ];
  const cols = r.w > r.h * 5 ? 6 : r.w < r.h * 0.8 ? 2 : 3;
  const lins = itens.length / cols;
  const vao = Math.min(r.w, r.h) * 0.035;
  const w = (r.w - vao * (cols - 1)) / cols;
  const h = Math.min((r.h - vao * (lins - 1)) / lins, w * 0.75);
  const pt = Math.max(16, Math.min(48, (h / PT) * 0.34, (w / PT) / 5));
  return itens.map(([v, rot], i) => X.caixa(
    { x: r.x + (i % cols) * (w + vao), y: r.y + Math.floor(i / cols) * (h + vao), w, h },
    [{ runs: [{ t: v, pt, b: true, cor: i ? 'tx1' : cores.accent }], depois: 2 }, { runs: [{ t: rot, pt: Math.max(10, Math.min(18, pt * 0.38)), suave: true }] }],
    { painel: true, margem: Math.min(w, h) * 0.08, ancora: 'ctr', nome: rot }
  )).join('');
}

// fotos (só no padrão Mais Internet, vindas do editor): Map id -> { buffer, mime, largura, altura }
function gerar(buffer, a, d, plano, fotos) {
  if (a.mais) return mais.gerar(buffer, d, plano, fotos);
  const x = new X.Pptx(buffer);
  const k = escala(a);
  const gerais = valoresGerais(d);

  const abrir = (s) => {
    const [tipo, ...resto] = s.base.split(':');
    const alvo = resto.join(':');
    return x.novoSlide(tipo === 'slide' ? { slide: x.slides[Number(alvo) - 1] } : { layout: alvo });
  };
  const semAnimacao = (sl) => X.tirar(X.filho(sl.doc.documentElement, 'timing'));
  const numeroDoSlide = (sl) => {
    const n = X.formas(x.xml(sl.layout.parte)).find((f) => f.ph && f.ph.tipo === 'sldNum');
    return n ? X.reservado(n.ph, 'Número do slide', [], { campo: true }) : '';
  };

  function capa(sl, s) {
    const linha2 = [d.titulo.includes(d.equipe) ? '' : d.equipe, d.periodo].filter(Boolean).join(' · ');
    if (!s.base.startsWith('slide:')) {
      const fs2 = X.formas(x.xml(sl.layout.parte));
      const t = fs2.find(ehTitulo);
      const sub = fs2.find((f) => f.ph && f.ph.tipo === 'subTitle') || fs2.find((f) => f.ph && f.ph.tipo === 'body');
      const h = t ? x.herdado(sl.layout, t.ph) : null;
      const r = (h && h.rect) || { x: x.L * 0.08, y: x.A * 0.35, w: x.L * 0.84, h: x.A * 0.2 };
      const pt = ajuste(d.titulo, r, h ? h.sz : 40);
      return x.desenhar(sl, (t ? X.reservado(t.ph, 'Título', [d.titulo], { sz: h && pt < h.sz ? pt : null }) : X.caixa(r, [{ runs: [{ t: d.titulo, pt, b: true }] }], { nome: 'Título' }))
        + (sub ? X.reservado(sub.ph, 'Subtítulo', [linha2, `Gerado em ${d.data}`]) : X.caixa({ ...r, y: r.y + r.h, h: x.A * 0.12 }, [{ runs: [{ t: linha2, pt: 18 * k }] }], { nome: 'Subtítulo' })));
    }
    const lista = X.formas(sl.doc);
    if (marcas(textoDoSlide(sl.doc)).length) return X.trocarMarcas(sl.doc.documentElement, comSub(gerais));
    const t = acharTitulo(x, lista);
    const g = a.bases[s.base].titulo;
    const real = t && !t.noGrupo && (t.rect || (t.ph && x.herdado(sl.layout, t.ph).rect));
    if (!t) return x.desenhar(sl, X.caixa({ x: x.L * 0.08, y: x.A * 0.35, w: x.L * 0.84, h: x.A * 0.25 }, [{ runs: [{ t: d.titulo, pt: 36 * k, b: true }], depois: 6 }, { runs: [{ t: linha2, pt: 18 * k }] }], { painel: true, margem: 182880 * k, ancora: 'ctr', nome: 'Título' }));
    const sub = lista.find((f) => f.ph && f.ph.tipo === 'subTitle') || lista.filter((f) => f !== t && f.nome === 'sp' && f.texto && !ehRodape(f, x)).sort((m, n) => tamanhoTexto(n.no) - tamanhoTexto(m.no))[0];
    const pt = real ? ajuste(d.titulo, sub ? real : { ...real, h: real.h * 0.65 }, g.sz) : g.sz;
    X.trocarTexto(t.no, sub ? [d.titulo] : [d.titulo, linha2], sub && pt >= g.sz ? null : pt);
    if (sub) X.trocarTexto(sub.no, [linha2]);
    return null;
  }

  // Slide de conteúdo sem marcadores: título + área livre
  function conteudo(sl, s) {
    const { titulo: g } = a.bases[s.base];
    const { area } = s;
    const pt = Math.min(ajuste(s.titulo, g, g.sz), g.sz);
    if (s.base.startsWith('slide:')) {
      const lista = X.formas(sl.doc);
      const t = acharTitulo(x, lista);
      for (const f of lista) {
        if (f === t || f.noGrupo) continue;
        const temTexto = f.nome === 'grpSp' ? !!textoDoSlide(f.no).trim() : !!f.texto;
        const guarda = ehRodape(f, x) || (!temTexto && f.nome !== 'graphicFrame' && !(f.ph && f.nome === 'sp'));
        if (!guarda && !(t && f.nome === 'grpSp' && t.noGrupo)) X.tirar(f.no);
      }
      semAnimacao(sl);
      if (t && !g.manual) X.trocarTexto(t.no, [s.titulo], pt < g.sz ? pt : null);
      else { if (t) X.tirar(t.no); x.desenhar(sl, X.caixa(g, [{ runs: [{ t: s.titulo, pt, b: true }] }], { ancora: 'ctr', nome: 'Título' })); }
    } else {
      const t = X.formas(x.xml(sl.layout.parte)).find(ehTitulo);
      x.desenhar(sl, (t ? X.reservado(t.ph, 'Título', [s.titulo], { rect: g.manual ? g : null, sz: pt < g.sz ? pt : null }) : X.caixa(g, [{ runs: [{ t: s.titulo, pt, b: true }] }], { ancora: 'ctr', nome: 'Título' })) + numeroDoSlide(sl));
    }
    return area;
  }

  function lista(sl, s, area) {
    const { colunas, cabecalho, pt, margem, alturas } = s.tabela;
    const linhas = s.linhas.map((i) => colunas.map((c) => ({ t: corta(d.linhas[i][c.campo], c.campo === 'titulo' ? 150 : 60), b: c.campo === 'entrega' && ['Vencida', 'Em atraso'].includes(d.linhas[i].entrega) })));
    x.desenhar(sl, X.tabela(area, { colunas, linhas, alturas, cabecalho, pt, cores: x.cores(sl.layout), margem }));
  }

  const doFiltro = (quais) => quais.map((g) => ({ titulo: GRAFICOS[g], itens: d.graficos[g].map((it) => ({ ...it, nome: corta(it.nome, 40) })) }));
  // Os da tela Dashboards, com as cores de destaque do tema do modelo
  function doPainel(sl, chaves) {
    const [a1, a2 = { cor: 'tx1', letra: 'bg1' }] = x.cores(sl.layout).acentos.length ? x.cores(sl.layout).acentos : [{ cor: 'tx1', letra: 'bg1' }, { cor: 'tx1', alfa: 60, letra: 'bg1' }];
    const cores = { abertas: a1, entregues: a2, prazo: [a1, a2, { cor: 'tx1', alfa: 30, letra: 'tx1' }] };
    return chaves.map((k) => (k === 'tendencia' ? P.tendencia(d.painel.serie, cores) : k === 'prazo' ? P.prazo(d.painel.serie, cores) : P.quebra(d.painel.quebras.find((q) => q.chave === k), cores, chaves.length > 1 ? 30 : 46)));
  }
  function graficos(sl, quais, area) {
    const vao = area.w * 0.025;
    const lado = area.w >= area.h * 1.2;
    const w = lado ? (area.w - vao * (quais.length - 1)) / quais.length : area.w;
    const h = lado ? area.h : (area.h - vao * (quais.length - 1)) / quais.length;
    const cor = x.cores(sl.layout).accent;
    quais.forEach((g, i) => x.grafico(sl, { x: area.x + (lado ? i * (w + vao) : 0), y: area.y + (lado ? 0 : i * (h + vao)), w, h }, { ...g, cor, pt: Math.max(10, 12 * k) }));
  }

  function ficha(sl, l, area) {
    const vao = area.w * 0.025;
    const pt = 14 * k;
    const m = 146304 * k;
    const esq = { ...area, w: area.w * 0.62 };
    const dir = { ...area, x: area.x + esq.w + vao, w: area.w - esq.w - vao };
    const lpt = (esq.w - 2 * m) / PT;
    const hAnd = l.andamento ? area.h * 0.32 : 0;
    const bloco = (r, titulo, texto) => X.caixa(r, [{ runs: [{ t: titulo, pt: pt * 0.86, b: true, suave: true }], depois: 4 }, { runs: [{ t: caber(texto, lpt, (r.h - 2 * m) / PT - pt * 1.6, pt), pt }] }], { painel: true, margem: m, nome: titulo });
    const fatos = [['Situação', l.situacao], ['Entrega', l.entrega], ['Atendente', l.atendente], ['Solicitante', l.solicitante], ['Equipe que pediu', l.equipesolicitante],
      ['Tipo', [l.tipo, l.categoria].filter(Boolean).join(' › ')], ['Prioridade', l.prioridade], ['Aberta em', l.abertura], ['Prazo', l.prazo], ['Encerrada em', l.encerramento]];
    const lf = (dir.w - 2 * m) / PT;
    const pf = Math.min(pt, ((dir.h - 2 * m) / PT) / (fatos.length * 1.5));
    x.desenhar(sl, bloco({ ...esq, h: area.h - (hAnd ? hAnd + vao : 0) }, 'Descrição', l.descricao || 'Sem descrição.')
      + (hAnd ? bloco({ ...esq, y: area.y + area.h - hAnd, h: hAnd }, 'Último andamento', l.andamento) : '')
      + X.caixa(dir, fatos.map(([r, v]) => ({ runs: [{ t: `${r}: `, pt: pf, suave: true }, { t: corta(v || '–', Math.max(12, Math.floor(lf / (pf * 0.53)) - r.length - 2)), pt: pf, b: true }], depois: pf * 0.3 })), { painel: true, margem: m, nome: 'Dados da demanda' }));
  }

  // Slide do modelo com marcadores
  function modelo(sl, s) {
    const info = a.slides[Number(s.base.slice(6)) - 1];
    const formas = X.formas(sl.doc);
    if (s.repetir) {
      const tr = X.tags(sl.doc, 'a', 'tr').find((l) => marcas(textoDoSlide(l)).some((m) => DA_DEMANDA.has(m)));
      for (const i of s.linhas) {
        const nova = tr.cloneNode(true);
        X.tags(nova, 'a', 'ext').filter((e) => e.getAttribute('uri') === '{0D108BD9-81ED-4DB2-BD59-A6C34878D82A}').forEach((e) => X.tirar(e.parentNode.childNodes.length === 1 ? e.parentNode : e));
        tr.parentNode.insertBefore(nova, tr);
        X.trocarMarcas(nova, comSub({ ...gerais, ...valoresDemanda(daTabela(d.linhas[i])) }));
      }
      X.tirar(tr);
    }
    const blocos = formas.filter((f) => f.nome === 'sp').map((f) => ({ f, m: marcas(f.texto).find(ehBloco) })).filter((b) => b.m);
    blocos.forEach((b, i) => {
      X.tirar(b.f.no);
      const area = info.blocos[i].rect;
      if (b.m === 'lista') lista(sl, s, area);
      else if (b.m === 'resumo') x.desenhar(sl, cartoesResumo(d, area, x.cores(sl.layout)));
      else graficos(sl, doFiltro([b.m.slice(8)]), area);
    });
    if (blocos.length) semAnimacao(sl);
    // Descrição e andamento: até o tamanho da caixa em que o marcador está
    let l = s.ficha === undefined ? null : d.linhas[s.ficha];
    if (l) {
      for (const f of X.formas(sl.doc).filter((q) => q.nome === 'sp' && q.texto.includes('{{'))) {
        const r = f.rect || (f.ph && x.herdado(sl.layout, f.ph).rect);
        if (!r) continue;
        const pt = tamanhoTexto(f.no) || (f.ph ? x.herdado(sl.layout, f.ph).sz : 18);
        const v = { ...l };
        for (const c of ['descricao', 'andamento', 'titulo']) v[c] = caber(l[c], r.w / PT - 24, Math.max(pt * 1.3, r.h / PT - 24), pt);
        X.trocarMarcas(f.no, comSub({ ...gerais, ...valoresDemanda(v) }));
      }
      l = { ...l, descricao: corta(l.descricao, 600), andamento: corta(l.andamento, 400) };
    }
    X.trocarMarcas(sl.doc.documentElement, comSub({ ...gerais, grupo: s.grupo || '', ...valoresDemanda(l) }));
  }

  for (const s of plano.slides) {
    const sl = abrir(s);
    if (s.tipo === 'capa') capa(sl, s);
    else if (s.tipo === 'fixo') continue; // cópia fiel do slide do modelo
    else if (s.tipo === 'fim') X.trocarMarcas(sl.doc.documentElement, comSub(gerais));
    else if (s.tipo === 'modelo') modelo(sl, s);
    else {
      const area = conteudo(sl, s);
      if (s.tipo === 'resumo') {
        const nota = Math.min(area.h * 0.12, 30 * PT * k);
        x.desenhar(sl, cartoesResumo(d, { ...area, h: area.h - nota }, x.cores(sl.layout)));
      } else if (s.tipo === 'graficos') graficos(sl, doFiltro(s.graficos), area);
      else if (s.tipo === 'painel') graficos(sl, doPainel(sl, s.chaves), area);
      else if (s.tipo === 'lista') lista(sl, s, area);
      else if (s.tipo === 'ficha') ficha(sl, d.linhas[s.ficha], area);
    }
  }
  return x.salvar({ titulo: d.titulo, autor: d.autor });
}

// ---------- Modelos importados ----------

const PADRAO = { id: 0, nome: 'Mais Internet (padrão)', padrao: true };
let analisePadrao = null;
function modeloDoSistema() {
  analisePadrao = analisePadrao || { ...analisar(modeloPadrao()), mais: true };
  return { ...PADRAO, analise: analisePadrao, config: lerConfig(analisePadrao), meu: false, administra: false };
}
const administra = (usuario, m) => m.usuario_id === usuario.id || (m.para_todos && temFuncao(usuario, 'admin.usuarios'));

// Modelos que a pessoa pode usar: o padrão, os que importou e os liberados para todos (o mais novo primeiro)
async function listarModelos(usuario) {
  const { rows } = await db.query(
    `SELECT m.*, u.nome AS dono_nome FROM apresentacao_modelos m LEFT JOIN usuarios u ON u.id = m.usuario_id
      WHERE m.usuario_id = $1 OR m.para_todos ORDER BY m.criado_em DESC, m.id DESC`, [usuario.id]);
  const modelos = [];
  for (const m of rows) {
    if (!m.analise || m.analise.versao !== VERSAO_ANALISE) {
      try {
        m.analise = analisar(await fs.promises.readFile(caminhoArquivo(m.arquivo)));
        await db.query('UPDATE apresentacao_modelos SET analise = $2 WHERE id = $1', [m.id, JSON.stringify(m.analise)]);
      } catch { continue; } // arquivo perdido: o modelo não é oferecido
    }
    modelos.push({ ...m, meu: m.usuario_id === usuario.id, administra: administra(usuario, m), config: lerConfig(m.analise, m.config || {}) });
  }
  return [modeloDoSistema(), ...modelos];
}
const buscarModelo = async (usuario, id) => (await listarModelos(usuario)).find((m) => m.id === id) || null;
const arquivoDoModelo = (m) => (m.padrao ? modeloPadrao() : fs.promises.readFile(caminhoArquivo(m.arquivo)));

async function importar(usuario, { buffer, nomeOriginal, nome, paraTodos }) {
  const analise = analisar(buffer);
  const original = String(nomeOriginal || 'modelo.pptx').slice(0, 200);
  const titulo = String(nome || '').trim().slice(0, 100) || original.replace(/\.(pptx|potx)$/i, '').slice(0, 100) || 'Modelo';
  const { rows: [q] } = await db.query('SELECT count(*)::int AS n FROM apresentacao_modelos WHERE usuario_id = $1', [usuario.id]);
  if (q.n >= 20) throw X.erroModelo('Você já tem 20 modelos. Exclua um que não usa mais.');
  const arquivo = `${crypto.randomBytes(16).toString('hex')}.pptx`;
  await fs.promises.writeFile(path.join(DIR, arquivo), buffer);
  try {
    const { rows: [m] } = await db.query(
      `INSERT INTO apresentacao_modelos (usuario_id, nome, arquivo, nome_original, tamanho, para_todos, analise) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, nome`,
      [usuario.id, titulo, arquivo, original, buffer.length, !!paraTodos, JSON.stringify(analise)]);
    return { ...m, analise };
  } catch (e) {
    await fs.promises.unlink(path.join(DIR, arquivo)).catch(() => {});
    throw e;
  }
}

async function salvarModelo(usuario, id, { nome, paraTodos, capa, conteudo, fim, fixos, rodape }) {
  const m = await buscarModelo(usuario, id);
  if (!m || !m.administra) return null;
  const titulo = String(nome || '').trim().slice(0, 100) || m.nome;
  const config = m.analise.marcados ? m.config : lerConfig(m.analise, { capa, conteudo, fim, fixos, rodape });
  await db.query('UPDATE apresentacao_modelos SET nome = $2, para_todos = $3, config = $4 WHERE id = $1', [id, titulo, !!paraTodos, JSON.stringify(config)]);
  return { nome: titulo };
}

async function excluirModelo(usuario, id) {
  const { rows: [m] } = await db.query('SELECT * FROM apresentacao_modelos WHERE id = $1', [id || 0]);
  if (!m || !administra(usuario, m)) return null;
  await db.query('DELETE FROM apresentacao_modelos WHERE id = $1', [id]);
  await fs.promises.unlink(caminhoArquivo(m.arquivo)).catch(() => {});
  return m;
}

module.exports = {
  RODAPES, AGRUPAR, GRAFICOS, MARCAS_GERAIS, MARCAS_BLOCO, MARCAS_DEMANDA, MAX_MB: X.MAX_MB, analisar, lerConfig, preparar, painel: P.painel, montarSerie: P.montarSerie, dados, preencherAndamentos, planejar, gerar, fmtDataHora,
  listarModelos, buscarModelo, arquivoDoModelo, importar, salvarModelo, excluirModelo, modeloDoSistema, modeloPadrao, modeloExemplo,
};
