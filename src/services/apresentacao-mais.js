// Padrão Mais Internet das Apresentações: a ordem dos slides, onde cada informação fica e as animações, iguais às do
// deck "Entregas Equipe de Sistemas", com os indicadores e gráficos da tela Dashboards (d.painel, apresentacao-painel.js)
// e o que ela não tem: pendentes, tipos com as categorias, situação, lista e detalhe. Os layouts, o fundo e os slides fixos vêm de apresentacao-padrao.js.
// Etapas: roteiro() (os itens que entram, conforme o que foi marcado) -> expandir() (cada item vira uma ou mais páginas,
// com os dados) -> desenhar() (as formas). O desenho é um só e sai em dois lugares: no .pptx (gerar(), com pptx.js) e na
// tela, no editor e no link público (apresentacao-web.js). Os itens são o que o editor guarda (apresentacao-itens.js).
// Regras do padrão:
// - Missão/valores e Nossas 4 chaves entram como são, sem nada por cima;
// - nada é desenhado abaixo de FUNDO (a faixa branca com o logo e os selos) nem fora das margens laterais;
// - tudo entra sozinho, sem clique, com deslocamentos curtos; cada barra dos gráficos cresce na sua vez.
// Medidas em pixels de um slide de 1920 x 1080. Cores: só as do tema do modelo.
const pptx = require('./pptx');
const { PT, corta, quebrar, caber, paginar, grupos, plural, tempo } = require('./apresentacao-texto');
const P = require('./apresentacao-painel');
const I = require('./apresentacao-itens');
const C = require('./apresentacao-comparar');
const { layoutParte, FIXOS, R, PX } = require('./apresentacao-padrao');
const { comTrocas } = require('./apresentacao-trocas');

const MAX_LISTA = 300;
const MAX_FICHAS = 60;
const TOPO = 310;
const FUNDO = 856;
const ESQ = 128;
const LARG = 1664;
const LETRA = 0.5; // largura média das letras da Segoe UI
const NEGRITO = 0.57; // e em negrito
const LINHA = 1.34;
const MEDIDA = { letra: LETRA, linha: LINHA };
const TINTA = 'bg2'; // texto sobre cartão branco
const VERDE = 'accent5';
const VERMELHO = 'accent6';
const CORES = { abertas: { cor: 'accent3' }, entregues: { cor: 'accent1:65' }, prazo: [{ cor: VERDE, letra: 'tx1' }, { cor: VERMELHO, letra: 'tx1' }, { cor: 'accent2', letra: TINTA }] };
const MARCA = 'Mais Internet';
const TELA = { L: 1920 * PX, A: 1080 * PX };

const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const pct = (n, total) => `${Math.round((n / total) * 100)}%`;
const semNome = (t) => /^(Sem |Outros\b)/.test(t);
const lider = (itens) => itens.find((i) => !semNome(i.nome)) || null;
const juntar = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}` : l[0]);
const corEntrega = (e) => (e === 'No prazo' ? VERDE : ['Em atraso', 'Vencida'].includes(e) ? VERMELHO : TINTA);
const demandas = (n) => plural(n, 'demanda', 'demandas');

// Maior letra (pt) em que o texto cabe na caixa; no mínimo, corta o texto
function encaixe(texto, wPx, hPx, max, min) {
  const w = (wPx * PX) / PT;
  const h = (hPx * PX) / PT;
  const palavra = Math.max(...texto.split(/\s+/).map((p) => p.length));
  for (let pt = max; pt >= min; pt -= 1) {
    if (palavra * pt * NEGRITO <= w && quebrar(texto, w, pt, NEGRITO).length * pt * 1.2 <= Math.max(h, pt * 1.2)) return { t: texto, pt };
  }
  return { t: caber(texto, w, h, min, { letra: NEGRITO, linha: 1.2 }), pt: min };
}

// ---------- Páginas de cada tipo de slide ----------

// Lista: a 1ª página de cada grupo tem a rosca (parte do total) à esquerda; as outras usam a largura toda
const COL_CURTA = [['numero', 'Nº', 0.7], ['titulo', 'Demanda', 4.6], ['atendente', 'Atendente', 1.8], ['entrega', 'Entrega', 1.25]];
const COL_LARGA = [['numero', 'Nº', 0.6], ['titulo', 'Demanda', 4.4], ['solicitante', 'Solicitante', 2], ['atendente', 'Atendente', 1.7], ['situacao', 'Situação', 1.4], ['prazo', 'Prazo', 1.3], ['entrega', 'Entrega', 1.15]];
const COL_PENDENTES = [['numero', 'Nº', 0.6], ['titulo', 'Demanda', 3.9], ['atendente', 'Atendente', 1.6], ['prazo', 'Prazo', 1.3], ['entrega', 'Entrega', 1.1]];
const MAX_TITULO = 95; // na lista, títulos longos ficam em até duas linhas
const PAPEL = { x: 28, y: 14 }; // respiro entre o cartão branco e a tabela
const dentro = (c) => R(c[0] + PAPEL.x, c[1] + PAPEL.y, c[2] - 2 * PAPEL.x, c[3] - 2 * PAPEL.y);
const CARTAO_CURTO = [720, TOPO, 1072, FUNDO - TOPO];
const CARTAO_LARGO = [ESQ, TOPO, LARG, FUNDO - TOPO];
const CARTAO_PENDENTES = [ESQ, TOPO, 1204, FUNDO - TOPO];
function pagina(indices, d, cartao, colunas, tirar) {
  const t = paginar(indices, d, dentro(cartao), TELA, tirar, { colunas, tamanho: 12, titulo: MAX_TITULO, ...MEDIDA });
  return t.paginas.map((p) => ({ cartao, linhas: p.linhas, tabela: { ...t, paginas: undefined, alturas: p.alturas } }));
}

const TITULO_BARRAS = {
  equipesolicitante: ({ graficos: g }) => {
    const eq = g.equipesolicitante;
    const top = eq.filter((i) => !semNome(i.nome)).slice(0, 2);
    return eq.length === 2 && eq[0].n === eq[1].n ? 'Pedidos divididos por igual' : top.length ? `${juntar((eq.length > 2 ? top : top.slice(0, 1)).map((i) => i.nome))} ${eq.length > 2 && top.length > 1 ? 'lideram' : 'lidera'} os pedidos` : 'Quem pediu';
  },
  atendente: () => 'Como as demandas estão divididas',
  situacao: (d) => `${d.resumo.encerradas} de ${demandas(d.resumo.total)} ${d.resumo.encerradas === 1 ? 'encerrada' : 'encerradas'}`,
};
const ROTULO_BARRAS = { equipesolicitante: 'Demandas por equipe que pediu', atendente: 'Demandas por atendente', situacao: 'Demandas por situação' };

// Cada tipo devolve as páginas prontas para desenhar, com o título automático. [] = não há dados para mostrar
const PAGINAS = {
  capa: (d, i) => [{ titulo: d.titulo, sub: i.sub || maiuscula(d.periodo) }],
  fixo: (d, i) => [{ titulo: FIXOS[i.n].nome, n: i.n }],
  pauta: (d, i, partes) => (partes.length ? [{ titulo: 'O que vamos apresentar', partes }] : []),
  tendencia({ painel: { serie } }) {
    if (!serie || !serie.abertas) return [];
    const pico = serie.pontos.reduce((m, x) => (x.abertas > m.abertas ? x : m));
    return [{ titulo: `${demandas(serie.abertas)} em ${serie.nome}, pico ${serie.unidade === 'mes' ? 'em' : 'na'} ${pico.completo}` }];
  },
  comparativo(d, i) {
    const c = C.montar(d, i);
    return c ? [{ titulo: c.titulo, comparativo: c }] : [];
  },
  prazo({ painel: { serie } }) {
    if (!serie || !serie.entregues) return [];
    const comPrazo = serie.no_prazo + serie.atrasadas;
    return [{ titulo: comPrazo ? `${pct(serie.no_prazo, comPrazo)} das entregas dentro do prazo` : `${plural(serie.entregues, 'entrega', 'entregas')} em ${serie.nome}` }];
  },
  tipos(d) {
    const t = lider(d.graficos.tipo);
    return d.graficos.tipo.length ? [{ titulo: t ? `${t.nome}: ${t.n} de ${demandas(d.resumo.total)}` : 'Demandas por tipo' }] : [];
  },
  barras: (d, i) => (d.graficos[i.campo].length ? [{ campo: i.campo, rotulo: ROTULO_BARRAS[i.campo], titulo: TITULO_BARRAS[i.campo](d) }] : []),
  pendentes({ pendentes: pend }) {
    const abertas = pend.linhas.map((l, i) => i).filter((i) => !pend.linhas[i].encerrada);
    if (!abertas.length) return [];
    const { emaberto, vencidas } = pend.resumo;
    return [{ titulo: `${demandas(emaberto)} em aberto, ${vencidas ? plural(vencidas, 'vencida', 'vencidas') : 'nenhuma vencida'}`, ...pagina(abertas.slice(0, 20), pend, CARTAO_PENDENTES, COL_PENDENTES)[0] }];
  },
  entregas({ painel: { serie, indicadores: k } }) {
    if (!k.entregues && !(serie && serie.entregues)) return [];
    return [{ titulo: !k.entregues ? 'Nenhuma entrega no período ainda' : `${plural(k.entregues, 'entrega', 'entregas')}${k.pct_no_prazo === null ? '' : !k.atrasadas ? (k.entregues === 1 ? ', no prazo' : ', nenhuma em atraso') : `, ${k.pct_no_prazo}% no prazo`}` }];
  },
  quebras(d, i) {
    const chaves = i.chaves.filter((c) => d.painel.quebras.some((q) => q.chave === c));
    return chaves.length ? [{ chaves, titulo: P.tituloQuebras(chaves) }] : [];
  },
  lista(d, i) {
    return grupos(d, i.por, MAX_LISTA).filter((gr) => !i.grupo || gr.nome === i.grupo).flatMap((gr) => {
      if (!gr.indices.length) return [];
      const [primeira] = pagina(gr.indices, d, CARTAO_CURTO, COL_CURTA, i.por);
      const resto = gr.indices.slice(primeira.linhas.length);
      const paginas = [primeira, ...(resto.length ? pagina(resto, d, CARTAO_LARGO, COL_LARGA, i.por) : [])];
      const rosca = gr.nome ? { n: gr.indices.length, legenda: 'das demandas' } : { n: d.resumo.encerradas, legenda: 'encerradas' };
      return paginas.map((p, n) => ({ sufixo: paginas.length > 1 ? ` – ${n + 1} de ${paginas.length}` : '', titulo: `${gr.nome || 'Demandas'} (${gr.indices.length})`, rosca: n ? null : rosca, ...p }));
    });
  },
  ficha(d, i) {
    for (const origem of ['linhas', 'pendentes']) {
      const linhas = origem === 'linhas' ? d.linhas : d.pendentes.linhas;
      const ficha = linhas.findIndex((l) => l.id === i.demanda);
      if (ficha >= 0) return [{ origem, ficha, titulo: `Demanda ${linhas[ficha].numero}: ${linhas[ficha].titulo}`, noSlide: `Demanda ${linhas[ficha].numero}` }];
    }
    return [];
  },
  proximos: (d, i) => (i.passos.length ? [{ passos: i.passos, titulo: i.passos.length === 1 ? 'O foco daqui para a frente' : `${['Duas', 'Três', 'Quatro'][i.passos.length - 2]} frentes para o próximo período` }] : []),
  secao: (d, i, partes) => [{ titulo: i.parte || 'Título da parte', sub: i.sub, partes }],
  blocos: (d, i, partes, fotos) => (i.blocos.some((b) => I.temConteudo(b, d, fotos)) ? [{ layout: i.layout, blocos: i.blocos, titulo: I.tituloBlocos(i) }] : []),
  fim: (d, i) => [{ titulo: 'Obrigado!', sub: i.sub || 'Perguntas?' }],
};

// Itens (o que o editor guarda) -> páginas. Devolve [{ item, paginas, auto, fora }], na ordem; fora = não aparece na
// apresentação (oculto ou sem dados). A pauta, a numeração das partes e a dos slides contam só o que aparece.
// fotos(id) = { largura, altura, ... } ou null
function expandir(d, itens, fotos = () => null) {
  const semPauta = itens.map((item) => ({ item, paginas: item.tipo === 'pauta' ? [] : PAGINAS[item.tipo](d, item, [], fotos) }));
  const partes = [...new Set(semPauta.filter((x) => !x.item.oculto && x.paginas.length && x.item.parte).map((x) => x.item.parte))];
  let numero = 0;
  return semPauta.map(({ item, paginas }) => {
    const prontas = item.tipo === 'pauta' ? PAGINAS.pauta(d, item, partes) : paginas;
    const fora = !!item.oculto || !prontas.length;
    const n = partes.indexOf(item.parte);
    const etiqueta = item.tipo === 'pauta' ? 'Pauta' : !item.parte ? MARCA : n < 0 ? item.parte : `${String(n + 1).padStart(2, '0')} · ${item.parte}`;
    const { icone } = I.TIPOS[item.tipo];
    return {
      item, fora, vazio: !prontas.length, auto: prontas.length ? prontas[0].noSlide || prontas[0].titulo : '',
      paginas: prontas.map((p, pg) => {
        if (!fora) numero += 1;
        const titulo = (item.titulo || p.titulo) + (p.sufixo || '');
        return { ...p, tipo: item.tipo, icone, etiqueta, titulo, trocas: (item.trocas || []).filter((t) => t.pg === pg), noSlide: item.titulo || p.noSlide || titulo, numero: fora ? null : numero };
      }),
    };
  });
}

// ---------- Roteiro ----------

// Os itens da apresentação automática. opcoes: { agrupar, resumo, graficos, lista, fichas }
function roteiro(d, opcoes) {
  const avisos = [];
  const itens = [{ tipo: 'capa' }, ...FIXOS.map((f, n) => ({ tipo: 'fixo', n })), { tipo: 'pauta' }];
  const parte = (nome, novos) => novos.forEach((i) => { if (PAGINAS[i.tipo](d, i, []).length) itens.push({ parte: nome, ...i }); });
  const { numeros, doAno } = nomesPartes(d);
  const g = d.graficos;
  if (d.encontradas > d.linhas.length) avisos.push(`O filtro trouxe ${d.encontradas} demandas: os números e gráficos usam as primeiras ${d.linhas.length}. Diminua o período para ter todas.`);
  if (opcoes.graficos) {
    parte(doAno || 'Comparativo', [{ tipo: 'tendencia' }, { tipo: 'comparativo', modo: 'meses' }, { tipo: 'prazo' }]);
    // Com um grupo só não há o que comparar
    const slides = [g.tipo.length > 1 && { tipo: 'tipos' }, ...['equipesolicitante', 'atendente', 'situacao'].map((campo) => g[campo].length > 1 && { tipo: 'barras', campo })].filter(Boolean);
    if (!slides.length) avisos.push('Gráficos: não há o que comparar nesse filtro (tudo cai no mesmo grupo).');
    parte(numeros, slides);
  }
  if (opcoes.resumo) parte('Pendentes', [{ tipo: 'pendentes' }]);
  if (opcoes.resumo) parte('Entregas', [{ tipo: 'entregas' }]);
  if (opcoes.graficos) parte('Entregas', P.paresDeQuebras(d.painel).map((chaves) => ({ tipo: 'quebras', chaves })));
  if (opcoes.lista) {
    if (d.linhas.length > MAX_LISTA) avisos.push(`A lista mostra as primeiras ${MAX_LISTA} demandas (na ordem do prazo). Os números e gráficos contam todas.`);
    parte('Lista das demandas', [{ tipo: 'lista', por: opcoes.agrupar, grupo: '' }]);
  }
  if (opcoes.fichas) {
    if (d.linhas.length > MAX_FICHAS) avisos.push(`Um slide por demanda: só as primeiras ${MAX_FICHAS}.`);
    parte('Demandas em detalhe', grupos(d, opcoes.agrupar, MAX_LISTA).flatMap((gr) => gr.indices).slice(0, MAX_FICHAS).map((i) => ({ tipo: 'ficha', demanda: d.linhas[i].id })));
  }
  if (new Set(itens.map((i) => i.parte).filter(Boolean)).size < 2) itens.splice(3, 1); // com uma parte só, a pauta não diz nada
  itens.push({ tipo: 'fim' });
  return { itens: itens.map((i) => I.normalizar(i)), avisos };
}
// Nomes de partes que dependem do período (o editor troca quando os dados são atualizados)
const nomesPartes = (d) => ({ doAno: d.painel.serie ? `Demandas em ${d.painel.serie.nome}` : '', numeros: `${maiuscula(d.periodo)} em números` });

const visiveis = (expandidos) => expandidos.filter((x) => !x.fora).flatMap((x) => x.paginas);
function planejar(d, opcoes) {
  const { itens, avisos } = roteiro(d, opcoes);
  return { slides: visiveis(expandir(d, itens)), avisos };
}

// ---------- Desenho ----------

// X = quem transforma as formas em arquivo ou em tela: { caixa, grupo, tabela, reservado }, com as medidas em EMU.
// p = o pincel de um slide: por(forma, efeito, ordem, texto|'fundo'), grafico(r, opcoes, efeito, ordem, categorias),
// foto(r, foto, { modo, foco, descr }, efeito, ordem), bloco(i) (o que vier depois é do bloco i) e vazio(r, icone, texto) (só no editor).
// Cada desenho entra com o efeito e a ordem (1 = junto com o título)
// ed: num texto, o campo do item que ele mostra ({ k: 'titulo' }, { k: 'bloco', i, c }...), para o editor saber o que
// muda quando a pessoa clica nele; texto sem ed vem dos dados e passa por apresentacao-trocas.js.
// X.edita = desenho para o editor: aparecem os campos vazios (fantasma), que não saem na apresentação
function desenhista(d, formas, fotos = () => null) {
  const { formas: X, pincel } = comTrocas(formas);
  const { edita } = formas;
  const { serie, indicadores: k } = d.painel;
  const pend = d.pendentes; // todas as em aberto agora (não só as do período), como em "Em aberto agora" dos Dashboards
  const fonte = `Fonte: Mais System. ${d.contagem}: ${d.periodo}.`;
  const fonteEntregas = `Fonte: Mais System. Entregas concluídas: ${d.periodo}.`;
  const doAno = () => `Fonte: Mais System, ${serie.nome}.${serie.parcial ? ` ${maiuscula(serie.pontos[serie.pontos.length - 1].completo)} parcial.` : ''}`;
  const reservado = (tipo, idx, nome, linhas, extra) => X.reservado({ tipo, idx }, nome, linhas, extra);

  // Etiqueta, título, fonte e número do slide, sempre nos mesmos lugares
  function topo(p, s, comFonte) {
    const t = encaixe(s.noSlide, LARG, 84, 32, 20);
    p.por(reservado('body', '10', 'Etiqueta', [s.etiqueta], s.tipo === 'pauta' ? {} : { ed: { k: 'parte' } }), 'fade', 1, true);
    p.por(reservado('title', '0', 'Título', [t.t], { sz: t.pt < 32 ? t.pt : null, ed: { k: 'titulo' } }), 'left', 1, true);
    return (ordem) => {
      if (comFonte) p.por(reservado('body', '11', 'Fonte', [corta(comFonte, 84)]), 'fade', ordem, true);
      p.por(reservado('sldNum', '4', 'Número do slide', [], { campo: true }), 'fade', ordem, true);
    };
  }

  // Número grande com um traço à esquerda
  function destaque(p, [px, py, w], valor, legenda, efeito, ordem, { cor = 'accent1', traco = cor } = {}) {
    const v = encaixe(String(valor), w - 32, 80, 36, 18);
    const h = 170;
    p.por(X.grupo(R(px, py, w, h), legenda, X.caixa(R(px, py, 4, h), [], { fundo: traco, nome: 'Traço' })
      + X.caixa(R(px + 32, py, w - 32, h), [{ runs: [{ t: v.t, pt: v.pt, b: true, cor }], depois: 2 }, { runs: [{ t: caber(legenda, ((w - 32) * PX) / PT, 46, 13, MEDIDA), pt: 13, cor: 'tx2' }] }], { ancora: 'ctr', nome: legenda })), efeito, ordem);
  }
  const papel = (p, c, efeito, ordem) => p.por(X.caixa(R(...c), [], { fundo: 'tx1', borda: { cor: 'tx2', w: 9525 }, raio: 16 * PX, nome: 'Cartão' }), efeito, ordem, 'fundo');

  function rosca(p, [cx, cy, lado], n, total, grande, linhas, ordem) {
    p.grafico(R(cx, cy, lado, lado), { tipo: 'rosca', titulo: linhas[0], itens: [{ nome: linhas[0], n, cor: 'accent1' }, { nome: 'Restante', n: Math.max(0, total - n), cor: 'accent3', alfa: 45 }], cor: 'accent1', pt: 12, fundo: null, semTitulo: true }, 'volta', ordem);
    p.por(X.caixa(R(cx + lado * 0.16, cy + lado * 0.25, lado * 0.68, lado * 0.5), [{ runs: [{ t: grande, pt: grande.length > 5 ? 40 : 54, b: true, cor: 'accent1' }] }, ...linhas.map((t) => ({ runs: [{ t, pt: 14, cor: 'tx2' }] }))], { ancora: 'ctr', alinhar: 'ctr', nome: 'Número da rosca' }), 'fade', ordem + 1, true);
  }

  function barras(p, r, titulo, itens, ordem) {
    const primeiro = lider(itens);
    p.grafico(r, {
      titulo, cor: 'accent2', pt: 12, letra: TINTA, fundo: 'tx1', redondo: true, esquerda: true,
      itens: itens.map((i) => ({ ...i, nome: corta(i.nome, 34), cor: i === primeiro ? 'accent1' : semNome(i.nome) ? 'accent3' : 'accent2' })),
    }, 'crescer', ordem, itens.length);
  }

  // Gráfico da tela Dashboards num cartão branco
  function painel(p, r, opcoes, efeito, ordem) {
    p.grafico(r, { pt: 12, ...opcoes, letra: TINTA, fundo: 'tx1', redondo: true }, efeito, ordem, opcoes.tipo === 'linhas' ? 0 : opcoes.itens.length);
  }

  // Comparativo: colunas com a variação embaixo (a última em dourado) ou o antes e o depois lado a lado
  function comparar(p, r, g, ordem, op = {}) {
    if (g.series) { painel(p, r, { ...P.comparativo({ grafico: g }, CORES), ...op }, g.tipo === 'linhas' ? 'tracar' : 'subir', ordem); return; }
    p.grafico(r, {
      pt: 12, ...op, tipo: 'colunas', titulo: g.titulo, cor: 'accent2', letra: TINTA, fundo: 'tx1', redondo: true, esquerda: true,
      itens: g.itens.map((i, k) => ({ ...i, cor: k === g.itens.length - 1 ? 'accent1' : 'accent2' })),
    }, 'subir', ordem, g.itens.length);
  }

  function tabela(p, s, efeito, ordem, dd = d, semPapel = false) {
    if (!semPapel) papel(p, s.cartao, efeito, ordem);
    const { colunas, cabecalho, pt, margem, alturas } = s.tabela;
    const linhas = s.linhas.map((i) => colunas.map((c) => {
      const l = dd.linhas[i];
      const forte = c.campo === 'entrega';
      return { t: corta(l[c.campo], c.campo === 'titulo' ? MAX_TITULO : 60), b: forte || c.campo === 'numero', cor: forte ? corEntrega(l.entrega) : TINTA, suave: !['titulo', 'entrega'].includes(c.campo) };
    }));
    p.por(X.tabela(dentro(s.cartao), { colunas, linhas, alturas, cabecalho, pt, margem, papel: TINTA }), efeito, ordem);
  }

  const DIREITA = [1372, 330, 420];
  const desenhos = {
    pauta(p, s) {
      const fim = topo(p, s);
      const partes = s.partes.length > 12 ? [...s.partes.slice(0, 11), `E mais ${s.partes.length - 11}`] : s.partes;
      const porColuna = Math.ceil(partes.length / 2);
      const passo = Math.min(110, 516 / porColuna); // com muitas partes, as linhas ficam mais juntas
      const h = passo - 30;
      partes.forEach((nome, i) => {
        const [cx, cy] = [i < porColuna ? ESQ : 992, 340 + (i % porColuna) * passo];
        const t = encaixe(nome, 680, h - 20, 16, 12);
        p.por(X.grupo(R(cx, cy, 800, h + 6), nome, X.caixa(R(cx, cy, 104, h), [{ runs: [{ t: String(i + 1).padStart(2, '0'), pt: 22, b: true, cor: 'accent1' }] }], { ancora: 'ctr', nome: 'Número' })
          + X.caixa(R(cx + 104, cy, 696, h), [{ runs: [{ t: t.t, pt: t.pt, b: true, ed: { k: 'pauta', de: nome } }] }], { ancora: 'ctr', nome }) + X.caixa(R(cx, cy + h + 4, 800, 2), [], { fundo: 'accent3', nome: 'Linha' })), 'left', i + 2);
      });
      fim(partes.length + 2);
    },
    tendencia(p, s) {
      const fim = topo(p, s, doAno());
      const { pontos } = serie;
      const mes = serie.unidade === 'mes';
      const pico = pontos.reduce((m, i) => (i.abertas > m.abertas ? i : m));
      const branco = { cor: 'tx1', traco: 'accent3' };
      destaque(p, [ESQ, 320, 420], serie.abertas, `${serie.abertas === 1 ? 'demanda aberta' : 'demandas abertas'} em ${serie.nome}`, 'left', 2);
      destaque(p, [ESQ, 505, 420], pico.abertas, mes ? `em ${pico.completo}, o maior mês` : `na ${pico.completo}, a maior`, 'left', 3, branco);
      if (serie.entregues) {
        destaque(p, [ESQ, 686, 420], serie.entregues, `${serie.entregues === 1 ? 'entregue' : 'entregues'} em ${serie.nome}`, 'left', 4, branco);
        painel(p, R(620, TOPO, 1172, FUNDO - TOPO), P.tendencia(serie, CORES), 'tracar', 2);
      } else { // só as em aberto no filtro: uma série, com o número em cada coluna
        destaque(p, [ESQ, 686, 420], Math.round(serie.abertas / pontos.length), `por ${mes ? 'mês' : 'semana'}, em média`, 'left', 4, branco);
        p.grafico(R(620, TOPO, 1172, FUNDO - TOPO), {
          tipo: 'colunas', titulo: `Demandas por ${mes ? 'mês' : 'semana'}`, cor: 'accent2', pt: 12, letra: TINTA, fundo: 'tx1', redondo: true, esquerda: true,
          itens: pontos.map((m) => ({ nome: m.rotulo, n: m.abertas, cor: m === pico ? 'accent1' : 'accent2' })),
        }, 'subir', 2, pontos.length);
      }
      fim(5);
    },
    comparativo(p, s) {
      const { grafico: g, destaques, nota } = s.comparativo;
      const fim = topo(p, s, `Fonte: Mais System${nota ? `. ${nota}` : `, dados de ${d.data}.`}`);
      destaques.forEach(([valor, legenda], i) => destaque(p, [ESQ, [320, 505, 686][i], 420], valor, legenda, 'left', i + 2, i ? { cor: 'tx1', traco: 'accent3' } : {}));
      comparar(p, R(620, TOPO, 1172, FUNDO - TOPO), g, 2);
      fim(5);
    },
    prazo(p, s) {
      const fim = topo(p, s, doAno());
      const comPrazo = serie.no_prazo + serie.atrasadas;
      destaque(p, [ESQ, 320, 420], comPrazo ? pct(serie.no_prazo, comPrazo) : '–', 'das entregas com prazo saíram em dia', 'left', 2);
      destaque(p, [ESQ, 505, 420], serie.no_prazo, serie.no_prazo === 1 ? 'entregue no prazo' : 'entregues no prazo', 'left', 3, { cor: 'tx1', traco: VERDE });
      destaque(p, [ESQ, 686, 420], serie.atrasadas, serie.atrasadas === 1 ? 'entregue com atraso' : 'entregues com atraso', 'left', 4, { cor: 'tx1', traco: VERMELHO });
      painel(p, R(620, TOPO, 1172, FUNDO - TOPO), P.prazo(serie, CORES), 'subir', 2);
      fim(5);
    },
    quebras(p, s) {
      const fim = topo(p, s, fonteEntregas);
      const n = s.chaves.length;
      const w = (LARG - 24 * (n - 1)) / n;
      s.chaves.forEach((c, i) => painel(p, R(ESQ + i * (w + 24), TOPO, w, FUNDO - TOPO), P.quebra(d.painel.quebras.find((q) => q.chave === c), CORES, n > 1 ? 34 : 50), 'crescer', i + 1));
      fim(4);
    },
    tipos(p, s) {
      const fim = topo(p, s, fonte);
      const cats = d.extras.categorias;
      const t = lider(d.graficos.tipo);
      barras(p, R(ESQ, TOPO, cats.length ? 940 : 1180, FUNDO - TOPO), `Demandas por tipo (total ${d.resumo.total})`, d.graficos.tipo, 1);
      if (cats.length) {
        // Cartão com as categorias mais pedidas, uma por linha
        const [cx, w] = [1112, 680];
        const linhas = cats.map((c, i) => {
          const y = TOPO + 100 + i * 54;
          return X.caixa(R(cx + 36, y, w - 140, 48), [{ runs: [{ t: caber(c.nome, ((w - 140) * PX) / PT, 24, 12, MEDIDA), pt: 12, cor: 'tx2' }] }], { ancora: 'ctr', nome: 'Categoria' })
            + X.caixa(R(cx + w - 104, y, 68, 48), [{ runs: [{ t: String(c.n), pt: 12, b: true, cor: i ? 'tx1' : 'accent1' }] }], { ancora: 'ctr', alinhar: 'r', nome: 'Quantidade' })
            + (i < cats.length - 1 ? X.caixa(R(cx + 36, y + 50, w - 72, 1), [], { fundo: 'accent3', nome: 'Linha' }) : '');
        }).join('');
        const h = 100 + cats.length * 54 + 14;
        p.por(X.grupo(R(cx, TOPO, w, h), 'Principais categorias', cartao([cx, TOPO, w, h]) + X.caixa(R(cx + 36, TOPO + 30, w - 72, 50), [{ runs: [{ t: 'Principais categorias', pt: 16, b: true }] }], { ancora: 'ctr', nome: 'Título do cartão' }) + linhas), 'right', 2);
      } else if (t) {
        destaque(p, DIREITA, pct(t.n, d.resumo.total), `das demandas são de ${t.nome}`, 'right', 2);
        destaque(p, [1372, 590, 420], d.extras.quantos.tipo, 'tipos de solicitação no período', 'right', 3, { cor: 'tx1', traco: 'accent3' });
      }
      fim(4);
    },
    barras(p, s) {
      const fim = topo(p, s, fonte);
      const itens = d.graficos[s.campo];
      const t = lider(itens);
      const { quantos, semAtendente } = d.extras;
      barras(p, R(ESQ, TOPO, 1180, FUNDO - TOPO), `${s.rotulo} (total ${d.resumo.total})`, itens, 1);
      const branco = { cor: 'tx1', traco: 'accent3' };
      if (t) destaque(p, DIREITA, pct(t.n, d.resumo.total), { equipesolicitante: `dos pedidos vieram de ${t.nome}`, atendente: `das demandas estão com ${t.nome}`, situacao: `das demandas: ${t.nome}` }[s.campo], 'right', 2);
      if (s.campo === 'equipesolicitante') destaque(p, [1372, 590, 420], quantos.equipesolicitante, quantos.equipesolicitante === 1 ? 'equipe pediu no período' : 'equipes pediram no período', 'right', 3, branco);
      else if (s.campo === 'atendente') destaque(p, [1372, 590, 420], semAtendente, 'em aberto sem atendente', 'right', 3, branco);
      else destaque(p, [1372, 590, 420], d.resumo.emaberto, 'ainda em aberto', 'right', 3, branco);
      fim(4);
    },
    pendentes(p, s) {
      const { emaberto, vencidas } = pend.resumo;
      const fim = topo(p, s, `Fonte: Mais System. Em aberto em ${d.data}${s.linhas.length < emaberto ? `, as ${s.linhas.length} de prazo mais próximo` : ''}.`);
      tabela(p, s, 'scale', 1, pend);
      destaque(p, [1392, 320, 400], emaberto, emaberto === 1 ? 'demanda em aberto' : 'demandas em aberto', 'right', 2);
      destaque(p, [1392, 505, 400], vencidas, 'com o prazo vencido', 'right', 3, { cor: 'tx1', traco: vencidas ? VERMELHO : 'accent3' });
      destaque(p, [1392, 686, 400], pend.extras.avencer, `${pend.extras.avencer === 1 ? 'vence' : 'vencem'} em até ${pend.extras.dias} dias`, 'right', 4, { cor: 'tx1', traco: 'accent3' });
      fim(5);
    },
    entregas(p, s) { // os cinco indicadores do topo da tela Dashboards
      const fim = topo(p, s, fonteEntregas);
      const r = pend.resumo;
      const comPrazo = k.no_prazo + k.atrasadas;
      rosca(p, [ESQ, 300, 556], k.no_prazo, comPrazo || 1, comPrazo ? `${k.pct_no_prazo}%` : '–', ['entregues no prazo', comPrazo ? `${k.no_prazo} de ${comPrazo} com prazo` : 'nenhuma com prazo ainda'], 1);
      const itens = [
        [k.entregues, k.entregues === 1 ? 'Entregue' : 'Entregues', `${plural(k.abertas, 'aberta', 'abertas')} no período`],
        [tempo(k.tempo_medio), 'Tempo médio de entrega', 'da abertura à conclusão'],
        [k.atrasadas, k.atrasadas === 1 ? 'Entregue com atraso' : 'Entregues com atraso', k.atrasadas ? 'concluídas depois do prazo' : 'nenhuma concluída depois do prazo'],
        [r.emaberto, 'Em aberto agora', `${plural(r.vencidas, 'vencida', 'vencidas')} e ${pend.extras.avencer} vencendo em até ${pend.extras.dias} dias`],
      ];
      itens.forEach(([v, t, sub], i) => cartaoTexto(p, [776 + (i % 2) * 520, 316 + Math.floor(i / 2) * 276, 496, 260], [[String(v), 36], [t, 16], [sub, 13]], i === 3, i + 2));
      fim(6);
    },
    lista(p, s) {
      const fim = topo(p, s, fonte);
      if (s.rosca) rosca(p, [ESQ, 324, 520], s.rosca.n, d.resumo.total, `${s.rosca.n}/${d.resumo.total}`, [`${pct(s.rosca.n, d.resumo.total)} ${s.rosca.legenda}`], 1);
      tabela(p, s, s.rosca ? 'right' : 'scale', s.rosca ? 2 : 1);
      fim(3);
    },
    ficha(p, s) {
      const l = (s.origem === 'pendentes' ? pend : d).linhas[s.ficha];
      const fim = topo(p, s, fonte);
      const [cx, cy, w, h] = [ESQ, 300, LARG, FUNDO - 300];
      const m = 48;
      const larg = w - 2 * m;
      const emPt = (px) => (px * PX) / PT;
      // Etiquetas: situação, entrega e prioridade
      let ex = cx + m;
      const etiquetas = [[l.situacao, 'accent1', TINTA], [l.entrega, corEntrega(l.entrega) === TINTA ? 'accent3' : corEntrega(l.entrega), 'tx1'], [`Prioridade ${l.prioridade.toLowerCase()}`, 'accent2', TINTA]].filter(([t]) => t).map(([t, fundo, cor]) => {
        const lw = Math.min(420, t.length * 14 + 48);
        const forma = X.caixa(R(ex, cy + 36, lw, 42), [{ runs: [{ t: corta(t, 26), pt: 12, b: true, cor }] }], { fundo, raio: 21 * PX, ancora: 'ctr', alinhar: 'ctr', nome: t });
        ex += lw + 16;
        return forma;
      }).join('');
      const titulo = encaixe(l.titulo, larg, 130, 24, 16);
      const hTitulo = Math.min(130, quebrar(titulo.t, emPt(larg), titulo.pt, NEGRITO).length * titulo.pt * LINHA * 2);
      const y = cy + 92 + hTitulo + 16;
      const alto = cy + h - 30 - y;
      const esq = 1020;
      const hAnd = l.andamento ? Math.min(170, alto * 0.42) : 0;
      const bloco = (by, bh, nome, t) => {
        const altura = emPt(bh) - 20;
        const pt = [15, 14, 13].find((q) => quebrar(t, emPt(esq), q, LETRA).length * q * LINHA <= altura) || 12; // texto curto fica maior
        return X.caixa(R(cx + m, by, esq, bh), [{ runs: [{ t: nome, pt: 11, b: true, cor: TINTA, suave: true }], depois: 2 }, { runs: [{ t: caber(t, emPt(esq), altura, pt, MEDIDA), pt, cor: TINTA }] }], { nome });
      };
      const fatos = [['Atendente', l.atendente], ['Solicitante', l.solicitante], ['Equipe', l.equipesolicitante], ['Tipo', [l.tipo, l.categoria].filter(Boolean).join(' › ')], ['Aberta em', l.abertura], ['Prazo', l.prazo], ['Encerrada em', l.encerramento]];
      const ld = larg - esq - 60;
      const pf = Math.min(14, emPt(alto) / (fatos.length * LINHA * 1.25));
      p.por(X.grupo(R(cx, cy, w, h), `Demanda ${l.numero}`, X.caixa(R(cx, cy, w, h), [], { fundo: 'tx1', borda: { cor: 'accent1', w: 19050 }, raio: 16 * PX, nome: 'Cartão' }) + etiquetas
        + X.caixa(R(cx + m, cy + 92, larg, hTitulo), [{ runs: [{ t: titulo.t, pt: titulo.pt, b: true, cor: TINTA }] }], { nome: 'Título da demanda' })
        + bloco(y, alto - (hAnd ? hAnd + 12 : 0), 'Descrição', l.descricao || 'Sem descrição.') + (hAnd ? bloco(y + alto - hAnd, hAnd, 'Último andamento', l.andamento) : '')
        + X.caixa(R(cx + m + esq + 28, y, 3, alto), [], { fundo: 'accent1', nome: 'Traço' })
        + X.caixa(R(cx + m + esq + 60, y, ld, alto), fatos.map(([r, v]) => ({ runs: [{ t: `${r}: `, pt: pf, cor: TINTA, suave: true }, { t: corta(v || '–', Math.max(10, Math.floor(emPt(ld) / (pf * LETRA)) - r.length - 2)), pt: pf, b: true, cor: TINTA }], depois: pf * 0.3 })), { nome: 'Dados da demanda' })), 'pop', 2);
      fim(3);
    },
    proximos(p, s) {
      const fim = topo(p, s);
      const n = s.passos.length;
      const h = n > 2 ? 256 : 330;
      s.passos.forEach((q, i) => { p.bloco(i); cartaoTexto(p, [ESQ + (i % 2) * 848, (n > 2 ? 316 : 360) + Math.floor(i / 2) * (h + 24), 816, h], [[String(i + 1).padStart(2, '0'), n > 2 ? 24 : 32], [q.titulo || (edita ? 'Título' : ''), n > 2 ? 18 : 20, { k: 'passo', i, c: 'titulo' }, !q.titulo], ...(q.detalhe || edita ? [[q.detalhe || 'Detalhe', n > 2 ? 13 : 15, { k: 'passo', i, c: 'detalhe' }, !q.detalhe]] : [])], i === n - 1, i + 2, 48); });
      p.bloco(null);
      fim(n + 2);
    },
  };

  const cartaoCores = (dourado) => ({ fundo: dourado ? 'accent1' : 'accent4', alfa: dourado ? 0 : 92, borda: { cor: dourado ? 'accent1' : 'accent3', w: 9525 }, raio: 16 * PX });
  const cartao = (c) => X.caixa(R(...c), [], { ...cartaoCores(false), nome: 'Cartão' });
  // Cartão com número, título e texto ([texto, letra, ed, fantasma]); o último da série é dourado
  function cartaoTexto(p, c, [num, tit, sub], dourado, ordem, margem = 36) {
    const w = c[2] - 2 * margem;
    const cor = (claro) => (dourado ? TINTA : claro);
    const v = encaixe(num[0], w, 80, num[1], 18);
    const t = encaixe(tit[0], w, tit[1] * 2 * 1.3 * (margem > 40 ? 2 : 1), tit[1], 12);
    const pars = [{ runs: [{ t: v.t, pt: v.pt, b: true, cor: cor('accent1') }], depois: 4 }, { runs: [{ t: t.t, pt: t.pt, b: true, cor: cor('tx1'), ed: tit[2], fantasma: tit[3] }], depois: 4 }];
    if (sub) pars.push({ runs: [{ t: caber(sub[0], (w * PX) / PT, sub[1] * LINHA * 2.05, sub[1], MEDIDA), pt: sub[1], cor: cor('tx2'), ed: sub[2], fantasma: sub[3] }] });
    p.por(X.caixa(R(...c), pars, { ...cartaoCores(dourado), margem: margem * PX * 0.75, ancora: 'ctr', nome: tit[0] }), 'rise', ordem, 'fundo');
  }

  // ---------- Blocos (slides montados no editor) ----------
  const VAZIO = { texto: ['notes', 'Escreva o texto'], foto: ['add_photo_alternate', 'Adicione uma foto'], numero: ['pin', 'Sem dados'], grafico: ['bar_chart', 'Sem dados neste período'], lista: ['table_rows', 'Nenhuma demanda'], vazio: ['add_box', 'Escolha o que entra aqui'] };
  const blocos = {
    texto(p, c, b, ordem, i) {
      const m = 36;
      const w = c[2] - 2 * m;
      const h = c[3] - 2 * 30;
      const cor = (claro) => (b.destaque ? TINTA : claro);
      const pars = [];
      let sobra = h;
      if (b.titulo || edita) {
        const t = encaixe(b.titulo || 'Título', w, 100, c[3] > 300 ? 22 : 18, 13);
        pars.push({ runs: [{ t: t.t, pt: t.pt, b: true, cor: cor('accent1'), ed: { k: 'bloco', i, c: 'titulo' }, fantasma: !b.titulo }], depois: 6 });
        if (b.titulo) sobra -= quebrar(t.t, (w * PX) / PT, t.pt, NEGRITO).length * t.pt * LINHA * 2 + 16;
      }
      if (b.texto) {
        const linhas = b.texto.split('\n').map((l) => l.replace(/^\s*[-*•]\s+/, '•  '));
        const usa = (pt) => linhas.reduce((a, l) => a + quebrar(l, (w * PX) / PT, pt, LETRA).length * pt * LINHA * 2 + 8, 0);
        const pt = [20, 18, 16, 14, 13].find((q) => usa(q) <= sobra) || 12;
        const cabem = usa(pt) <= sobra ? linhas : caber(linhas.join('\n'), (w * PX) / PT, ((sobra * 0.86) * PX) / PT, pt, MEDIDA).split('\n');
        cabem.forEach((l) => pars.push({ runs: [{ t: l, pt, cor: cor('tx1'), ed: { k: 'bloco', i, c: 'texto' } }], depois: 4 }));
      } else if (edita) pars.push({ runs: [{ t: 'Escreva o texto', pt: 16, cor: cor('tx1'), ed: { k: 'bloco', i, c: 'texto' }, fantasma: true }], depois: 4 });
      p.por(X.caixa(R(...c), pars, { ...cartaoCores(b.destaque), margem: m * PX, margemY: 30 * PX, ancora: 'ctr', nome: b.titulo || 'Texto' }), 'rise', ordem, 'fundo');
    },
    numero(p, c, b, ordem, i) {
      const n = I.NUMEROS[b.numero].ver(d);
      const grande = c[3] > 300;
      cartaoTexto(p, c, [[n.valor, grande ? 60 : 40], [b.legenda || n.legenda, grande ? 18 : 15, { k: 'bloco', i, c: 'legenda' }], [n.sub, 12]], b.destaque, ordem);
    },
    foto(p, c, b, ordem, i) {
      const f = fotos(b.foto);
      const [x, y, w, h] = c;
      const legenda = b.legenda ? caber(b.legenda, ((w - 48) * PX) / PT, 40, 13, MEDIDA) : '';
      const pe = legenda ? 14 + quebrar(legenda, ((w - 48) * PX) / PT, 13, LETRA).length * 36 : 0;
      // Moldura do padrão: cartão com borda e cantos arredondados, igual aos outros, com a foto dentro
      p.por(X.caixa(R(...c), [], { ...cartaoCores(false), alfa: 0, nome: 'Moldura' }), 'rise', ordem, 'fundo');
      const m = 12;
      let q = [x + m, y + m, w - 2 * m, h - 2 * m - pe];
      if (b.modo === 'inteira') { // a foto toda aparece, centralizada
        const e = Math.min(q[2] / f.largura, q[3] / f.altura);
        q = [q[0] + (q[2] - f.largura * e) / 2, q[1] + (q[3] - f.altura * e) / 2, f.largura * e, f.altura * e];
      }
      p.foto(R(...q), f, { modo: b.modo, foco: b.foco, descr: b.legenda || 'Foto' }, 'rise', ordem);
      if (legenda) p.por(X.caixa(R(x + 24, y + h - pe - 8, w - 48, pe), [{ runs: [{ t: legenda, pt: 13, cor: 'tx2', ed: { k: 'bloco', i, c: 'legenda' } }] }], { ancora: 'ctr', alinhar: 'ctr', nome: 'Legenda' }), 'rise', ordem, true);
    },
    grafico(p, c, b, ordem) {
      const g = P.graficoDoBloco(d, b.grafico, CORES);
      const [, , w, h] = c;
      const raso = h < 300; // espaço baixo: letra menor e menos linhas na grade
      const cabem = Math.max(2, Math.floor((h - (g.series ? 130 : 90)) / (raso ? 40 : 46))); // barras: o resto vira "Outros"
      if (b.grafico.startsWith('comparar:')) return comparar(p, R(...c), g.series ? { ...g, series: g.series.map((x) => x.nome) } : { ...g, itens: g.itens.map((i) => (w < 900 && g.itens.length > 6 ? { ...i, sub: '' } : i)) }, ordem, { compacto: w < 900 || h < 400, raso, pt: raso ? 10 : 12 });
      if (!g.series) return barras(p, R(...c), g.titulo, P.juntarResto(g.itens, cabem), ordem);
      const deitado = g.tipo === 'barras';
      return painel(p, R(...c), { ...g, itens: deitado ? P.juntarResto(g.itens, cabem) : g.itens, compacto: !deitado && (w < 900 || h < 400), raso, pt: raso ? 10 : 12 }, g.tipo === 'linhas' ? 'tracar' : deitado ? 'crescer' : 'subir', ordem);
    },
    lista(p, c, b, ordem, i) {
      const l = I.LISTAS[b.lista].ver(d, b);
      const [x, y, w, h] = c;
      const colunas = w > 1000 ? COL_CURTA : w > 700 ? COL_CURTA.filter(([n]) => n !== 'atendente') : [['numero', 'Nº', 1], ['titulo', 'Demanda', 4.6]];
      const area = [x, y + 44, w, h - 38];
      const [t] = pagina(l.linhas.map((_, n) => n), l, area, colunas);
      papel(p, c, 'scale', ordem);
      p.por(X.caixa(R(x + 40, y + 16, w - 80, 44), [{ runs: [{ t: corta(b.titulo || l.nome, Math.floor((w - 80) / 20)), pt: 14, b: true, cor: TINTA, ed: { k: 'bloco', i, c: 'titulo' } }, { fixo: true, t: `   ${t.linhas.length < l.total ? `${t.linhas.length} de ${l.total}` : l.total}`, pt: 12, cor: TINTA, suave: true }] }], { ancora: 'ctr', nome: 'Título da lista' }), 'scale', ordem, true);
      tabela(p, t, 'scale', ordem, l, true);
    },
  };
  desenhos.blocos = (p, s) => {
    const doPeriodo = s.blocos.some((b) => ['numero', 'grafico', 'lista'].includes(b.tipo) && I.temConteudo(b, d, fotos));
    const fim = topo(p, s, doPeriodo ? `Fonte: Mais System, ${d.periodo}. Dados de ${d.data}.` : '');
    I.LAYOUTS[s.layout].caixas.forEach(([x, y, w, h], i) => {
      const b = s.blocos[i];
      const c = [ESQ + x, TOPO + y, w, h];
      p.bloco(i);
      if (b && (I.temConteudo(b, d, fotos) || (edita && b.tipo === 'texto'))) blocos[b.tipo](p, c, b, i + 2, i);
      else p.vazio(R(...c), ...VAZIO[(b && b.tipo) || 'vazio']);
    });
    p.bloco(null);
    fim(s.blocos.length + 2);
  };

  const ABERTURAS = ['capa', 'secao', 'fim'];
  // Um slide (menos os fixos, que são só a arte)
  return function desenhar(pincelDoSlide, s) {
    const p = pincel(pincelDoSlide, s);
    if (!ABERTURAS.includes(s.tipo)) { desenhos[s.tipo](p, s); return; }
    const capa = s.tipo === 'capa';
    const t = encaixe(s.titulo, LARG, capa ? 390 : 150, 60, 28);
    const [n, nome] = s.etiqueta.split(' · '); // abertura de parte: "02 · Entregas"; com o título igual ao nome, "Parte 02"
    const etiqueta = s.tipo === 'secao' ? (nome === s.titulo ? `Parte ${n}` : s.etiqueta) : s.titulo.includes(d.equipe) || !capa ? MARCA : `${MARCA} · ${d.equipe}`;
    p.por(reservado('body', '10', 'Etiqueta', [corta(etiqueta, 60)], s.tipo === 'secao' ? { ed: { k: 'parte' } } : {}), 'fade', 1, true);
    p.por(reservado('ctrTitle', '0', 'Título', [t.t], { sz: t.pt < 60 ? t.pt : null, ed: { k: 'titulo' } }), 'rise', 2, true);
    if (s.sub || edita) p.por(reservado('subTitle', '1', 'Subtítulo', [corta(s.sub || 'Subtítulo', 90)], { ed: { k: 'sub' }, fantasma: !s.sub }), 'fade', 4, true);
  };
}

// ---------- PowerPoint ----------

const LAYOUT = { capa: 'capa', fim: 'fim', secao: 'fim' };
const transicao = (tipo) => (['capa', 'secao', 'pauta', 'fixo'].includes(tipo) ? 'fade' : 'push');

// fotos: Map id -> { buffer, mime, largura, altura }
function gerar(buffer, d, plano, fotos = new Map()) {
  const x = new pptx.Pptx(buffer);
  const slidesFixos = x.slides;
  const desenhar = desenhista(d, pptx, (id) => fotos.get(id) || null);
  for (const s of plano.slides) {
    if (s.tipo === 'fixo') {
      x.animar(x.novoSlide({ slide: slidesFixos[s.n] }), [], transicao('fixo')); // a arte já aparece inteira: só a passagem é suave
      continue;
    }
    const sl = x.novoSlide({ layout: layoutParte(LAYOUT[s.tipo] || 'titulo') });
    const itens = [];
    const p = {
      por: (xml, efeito, ordem, textoOuFundo) => x.desenhar(sl, xml).forEach((id) => itens.push({ id, efeito, ordem, texto: textoOuFundo })),
      grafico: (r, opcoes, efeito, ordem, categorias) => itens.push({ id: x.grafico(sl, r, opcoes), efeito, ordem, categorias }),
      foto: (r, f, opcoes, efeito, ordem) => itens.push({ id: x.foto(sl, r, f, { ...opcoes, raio: 10 * PX }), efeito, ordem }),
      bloco() {}, vazio() {},
    };
    desenhar(p, s);
    x.animar(sl, itens, transicao(s.tipo));
  }
  return x.salvar({ titulo: d.titulo, autor: d.autor });
}

module.exports = { roteiro, expandir, visiveis, planejar, gerar, desenhista, transicao, nomesPartes, encaixe };
