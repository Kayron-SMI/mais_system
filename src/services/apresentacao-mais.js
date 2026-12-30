// Padrão Mais Internet das Apresentações: a ordem dos slides, onde cada informação fica e as animações, iguais às do
// deck "Entregas Equipe de Sistemas", com os indicadores e gráficos da tela Dashboards (d.painel, apresentacao-painel.js)
// e o que ela não tem: pendentes, tipos com as categorias, situação, lista, detalhe e próximos passos. Os layouts, o fundo e os slides fixos vêm de apresentacao-padrao.js.
// Regras do padrão:
// - Missão/valores e Nossas 4 chaves entram como são, sem nada por cima;
// - nada é desenhado abaixo de FUNDO (a faixa branca com o logo e os selos) nem fora das margens laterais;
// - tudo entra sozinho, sem clique, com deslocamentos curtos; cada barra dos gráficos cresce na sua vez.
// Medidas em pixels de um slide de 1920 x 1080. Cores: só as do tema do modelo.
const X = require('./pptx');
const { PT, corta, quebrar, caber, paginar, grupos, plural, tempo } = require('./apresentacao-texto');
const P = require('./apresentacao-painel');
const { layoutParte, FIXOS, R, PX } = require('./apresentacao-padrao');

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

const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const pct = (n, total) => `${Math.round((n / total) * 100)}%`;
const semNome = (t) => /^(Sem |Outros )/.test(t);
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

// ---------- Plano ----------

// Próximos passos: um por linha, "Título: detalhe"; sem nada escrito, saem do que está vencido, a vencer ou sem atendente
function lerPassos(texto, d) {
  const escritos = String(texto || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 4).map((l) => {
    const i = l.indexOf(':');
    return i > 0 && i < 60 ? { titulo: l.slice(0, i).trim(), detalhe: maiuscula(l.slice(i + 1).trim()) } : { titulo: l, detalhe: '' };
  });
  if (escritos.length) return escritos;
  const { vencidas } = d.resumo;
  const { avencer, semAtendente, dias } = d.extras;
  const passos = [];
  if (vencidas) passos.push({ titulo: 'Zerar os atrasos', detalhe: `Tratar ${plural(vencidas, 'demanda vencida', 'demandas vencidas')}${avencer ? ` e ${avencer} que ${avencer === 1 ? 'vence' : 'vencem'} em até ${dias} dias` : ''}` });
  else if (avencer) passos.push({ titulo: 'Cumprir os próximos prazos', detalhe: `${demandas(avencer)} ${avencer === 1 ? 'vence' : 'vencem'} em até ${dias} dias` });
  if (semAtendente) passos.push({ titulo: 'Definir os responsáveis', detalhe: `${demandas(semAtendente)} em aberto sem atendente` });
  return passos;
}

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
function pagina(indices, d, a, cartao, colunas, tirar) {
  const t = paginar(indices, d, dentro(cartao), a, tirar, { colunas, tamanho: 12, titulo: MAX_TITULO, ...MEDIDA });
  return t.paginas.map((p) => ({ cartao, linhas: p.linhas, tabela: { ...t, paginas: undefined, alturas: p.alturas } }));
}

// opcoes: { agrupar, resumo, graficos, lista, fichas, proximos, passos }
function planejar(a, d, opcoes) {
  const avisos = [];
  const partes = []; // [{ nome, slides }]: cada parte é um item da pauta e numera a etiqueta dos slides
  const parte = (nome, slides) => { if (slides.length) partes.push({ nome, slides }); };
  const { total } = d.resumo;
  const g = d.graficos;
  const pend = d.pendentes; // todas as em aberto agora (não só as do período), como em "Em aberto agora" dos Dashboards
  const { serie, indicadores: k } = d.painel;
  if (d.encontradas > d.linhas.length) avisos.push(`O filtro trouxe ${d.encontradas} demandas: os números e gráficos usam as primeiras ${d.linhas.length}. Diminua o período para ter todas.`);

  if (opcoes.graficos) {
    if (serie) {
      const doAno = [];
      const pico = serie.pontos.reduce((m, x) => (x.abertas > m.abertas ? x : m));
      if (serie.abertas) doAno.push({ tipo: 'tendencia', icone: 'monitoring', titulo: `${demandas(serie.abertas)} em ${serie.nome}, pico ${serie.unidade === 'mes' ? 'em' : 'na'} ${pico.completo}` });
      const comPrazo = serie.no_prazo + serie.atrasadas;
      if (serie.entregues) doAno.push({ tipo: 'prazo', icone: 'event_available', titulo: comPrazo ? `${pct(serie.no_prazo, comPrazo)} das entregas dentro do prazo` : `${plural(serie.entregues, 'entrega', 'entregas')} em ${serie.nome}` });
      parte(`Demandas em ${serie.nome}`, doAno);
    }
    const slides = [];
    const t = lider(g.tipo);
    if (g.tipo.length > 1) slides.push({ tipo: 'tipos', icone: 'bar_chart', titulo: t ? `${t.nome}: ${t.n} de ${demandas(total)}` : 'Demandas por tipo' });
    const eq = g.equipesolicitante;
    const top = eq.filter((i) => !semNome(i.nome)).slice(0, 2);
    if (eq.length > 1) slides.push({ tipo: 'barras', campo: 'equipesolicitante', rotulo: 'Demandas por equipe que pediu', icone: 'bar_chart', titulo: eq.length === 2 && eq[0].n === eq[1].n ? 'Pedidos divididos por igual' : top.length ? `${juntar((eq.length > 2 ? top : top.slice(0, 1)).map((i) => i.nome))} ${eq.length > 2 && top.length > 1 ? 'lideram' : 'lidera'} os pedidos` : 'Quem pediu' });
    if (g.atendente.length > 1) slides.push({ tipo: 'barras', campo: 'atendente', rotulo: 'Demandas por atendente', icone: 'bar_chart', titulo: 'Como as demandas estão divididas' });
    if (g.situacao.length > 1) slides.push({ tipo: 'barras', campo: 'situacao', rotulo: 'Demandas por situação', icone: 'bar_chart', titulo: `${d.resumo.encerradas} de ${demandas(total)} ${d.resumo.encerradas === 1 ? 'encerrada' : 'encerradas'}` });
    if (!slides.length) avisos.push('Gráficos: não há o que comparar nesse filtro (tudo cai no mesmo grupo).');
    parte(`${maiuscula(d.periodo)} em números`, slides);
  }
  if (opcoes.resumo) {
    const abertas = pend.linhas.map((l, i) => i).filter((i) => !pend.linhas[i].encerrada);
    if (abertas.length) {
      const [p] = pagina(abertas.slice(0, 20), pend, a, CARTAO_PENDENTES, COL_PENDENTES);
      parte('Pendentes', [{ tipo: 'pendentes', icone: 'pending_actions', titulo: `${demandas(abertas.length)} em aberto, ${pend.resumo.vencidas ? plural(pend.resumo.vencidas, 'vencida', 'vencidas') : 'nenhuma vencida'}`, ...p }]);
    }
  }
  const entregas = [];
  if (opcoes.resumo && (k.entregues || (serie && serie.entregues))) entregas.push({ tipo: 'entregas', icone: 'task_alt', titulo: !k.entregues ? 'Nenhuma entrega no período ainda' : `${plural(k.entregues, 'entrega', 'entregas')}${k.pct_no_prazo === null ? '' : !k.atrasadas ? (k.entregues === 1 ? ', no prazo' : ', nenhuma em atraso') : `, ${k.pct_no_prazo}% no prazo`}` });
  if (opcoes.graficos) P.paresDeQuebras(d.painel).forEach((q) => entregas.push({ tipo: 'quebras', icone: 'bar_chart', ...q }));
  parte('Entregas', entregas);
  if (opcoes.lista) {
    const slides = [];
    if (d.linhas.length > MAX_LISTA) avisos.push(`A lista mostra as primeiras ${MAX_LISTA} demandas (na ordem do prazo). Os números e gráficos contam todas.`);
    for (const gr of grupos(d, opcoes.agrupar, MAX_LISTA)) {
      const [primeira] = pagina(gr.indices, d, a, CARTAO_CURTO, COL_CURTA, opcoes.agrupar);
      const resto = gr.indices.slice(primeira.linhas.length);
      const paginas = [primeira, ...(resto.length ? pagina(resto, d, a, CARTAO_LARGO, COL_LARGA, opcoes.agrupar) : [])];
      const rosca = gr.nome ? { n: gr.indices.length, legenda: 'das demandas' } : { n: d.resumo.encerradas, legenda: 'encerradas' };
      paginas.forEach((p, i) => slides.push({ tipo: 'lista', icone: 'table_rows', titulo: `${gr.nome || 'Demandas'} (${gr.indices.length})${paginas.length > 1 ? ` – ${i + 1} de ${paginas.length}` : ''}`, rosca: i ? null : rosca, ...p }));
    }
    parte('Lista das demandas', slides);
  }
  if (opcoes.fichas) {
    if (d.linhas.length > MAX_FICHAS) avisos.push(`Um slide por demanda: só as primeiras ${MAX_FICHAS}.`);
    parte('Demandas em detalhe', grupos(d, opcoes.agrupar, MAX_LISTA).flatMap((gr) => gr.indices).slice(0, MAX_FICHAS).map((i) => ({ tipo: 'ficha', icone: 'description', ficha: i, titulo: `Demanda ${d.linhas[i].numero}: ${d.linhas[i].titulo}` })));
  }
  if (opcoes.proximos) {
    const passos = lerPassos(opcoes.passos, pend);
    parte('Próximos passos', passos.length ? [{ tipo: 'proximos', icone: 'flag', passos, titulo: passos.length === 1 ? 'O foco daqui para a frente' : `${['Duas', 'Três', 'Quatro'][passos.length - 2]} frentes para o próximo período` }] : []);
  }

  const slides = [
    { tipo: 'capa', icone: 'slideshow', titulo: d.titulo },
    ...FIXOS.map((f, i) => ({ tipo: 'fixo', icone: 'lock', titulo: f.nome, n: i })),
  ];
  if (partes.length > 1) slides.push({ tipo: 'pauta', icone: 'format_list_numbered', titulo: 'O que vamos apresentar', etiqueta: 'Pauta', partes: partes.map((p) => p.nome) });
  partes.forEach((p, i) => p.slides.forEach((s) => slides.push({ ...s, etiqueta: `${String(i + 1).padStart(2, '0')} · ${p.nome}` })));
  slides.push({ tipo: 'fim', icone: 'waving_hand', titulo: 'Obrigado!' });
  return { slides, avisos };
}

// ---------- Montagem ----------

function gerar(buffer, a, d, plano) {
  const x = new X.Pptx(buffer);
  const [slidesFixos, marca] = [x.slides, 'Mais Internet'];
  const { serie, indicadores: k } = d.painel;
  const pend = d.pendentes;
  const fonte = `Fonte: Mais System. ${d.contagem}: ${d.periodo}.`;
  const fonteEntregas = `Fonte: Mais System. Entregas concluídas: ${d.periodo}.`;
  const doAno = () => `Fonte: Mais System, ${serie.nome}.${serie.parcial ? ` ${maiuscula(serie.pontos[serie.pontos.length - 1].completo)} parcial.` : ''}`;

  // Cada desenho entra com o efeito e a ordem (1 = junto com o título)
  function pintor(sl) {
    const itens = [];
    return {
      itens,
      por: (xml, efeito, ordem, textoOuFundo) => x.desenhar(sl, xml).forEach((id) => itens.push({ id, efeito, ordem, texto: textoOuFundo })),
      grafico: (r, opcoes, efeito, ordem, categorias) => itens.push({ id: x.grafico(sl, r, opcoes), efeito, ordem, categorias }),
    };
  }
  const reservado = (tipo, idx, nome, linhas, extra) => X.reservado({ tipo, idx }, nome, linhas, extra);

  // Etiqueta, título, fonte e número do slide, sempre nos mesmos lugares
  function topo(p, s, comFonte) {
    const t = encaixe(s.titulo, LARG, 84, 32, 20);
    p.por(reservado('body', '10', 'Etiqueta', [s.etiqueta]), 'fade', 1, true);
    p.por(reservado('title', '0', 'Título', [t.t], { sz: t.pt < 32 ? t.pt : null }), 'left', 1, true);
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
    p.grafico(r, { ...opcoes, pt: 12, letra: TINTA, fundo: 'tx1', redondo: true }, efeito, ordem, opcoes.tipo === 'linhas' ? 0 : opcoes.itens.length);
  }

  function tabela(p, s, efeito, ordem, dd = d) {
    papel(p, s.cartao, efeito, ordem);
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
      const porColuna = Math.ceil(s.partes.length / 2);
      s.partes.forEach((nome, i) => {
        const [cx, cy] = [i < porColuna ? ESQ : 992, 340 + (i % porColuna) * 110];
        const t = encaixe(nome, 680, 60, 16, 12);
        p.por(X.grupo(R(cx, cy, 800, 86), nome, X.caixa(R(cx, cy, 104, 80), [{ runs: [{ t: String(i + 1).padStart(2, '0'), pt: 22, b: true, cor: 'accent1' }] }], { ancora: 'ctr', nome: 'Número' })
          + X.caixa(R(cx + 104, cy, 696, 80), [{ runs: [{ t: t.t, pt: t.pt, b: true }] }], { ancora: 'ctr', nome }) + X.caixa(R(cx, cy + 84, 800, 2), [], { fundo: 'accent3', nome: 'Linha' })), 'left', i + 2);
      });
      fim(s.partes.length + 2);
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
      const l = d.linhas[s.ficha];
      const fim = topo(p, { ...s, titulo: `Demanda ${l.numero}` }, fonte);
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
      s.passos.forEach((q, i) => cartaoTexto(p, [ESQ + (i % 2) * 848, (n > 2 ? 316 : 360) + Math.floor(i / 2) * (h + 24), 816, h], [[String(i + 1).padStart(2, '0'), n > 2 ? 24 : 32], [q.titulo, n > 2 ? 18 : 20], ...(q.detalhe ? [[q.detalhe, n > 2 ? 13 : 15]] : [])], i === n - 1, i + 2, 48));
      fim(n + 2);
    },
  };

  const cartao = (c, dourado) => X.caixa(R(...c), [], { fundo: dourado ? 'accent1' : 'accent4', alfa: dourado ? 0 : 92, borda: { cor: dourado ? 'accent1' : 'accent3', w: 9525 }, raio: 16 * PX, nome: 'Cartão' });
  // Cartão com número, título e texto; o último da série é dourado
  function cartaoTexto(p, c, [num, tit, sub], dourado, ordem, margem = 36) {
    const w = c[2] - 2 * margem;
    const cor = (claro) => (dourado ? TINTA : claro);
    const v = encaixe(num[0], w, 80, num[1], 18);
    const t = encaixe(tit[0], w, tit[1] * 2 * 1.3 * (margem > 40 ? 2 : 1), tit[1], 12);
    const pars = [{ runs: [{ t: v.t, pt: v.pt, b: true, cor: cor('accent1') }], depois: 4 }, { runs: [{ t: t.t, pt: t.pt, b: true, cor: cor('tx1') }], depois: 4 }];
    if (sub) pars.push({ runs: [{ t: caber(sub[0], (w * PX) / PT, sub[1] * LINHA * 2.05, sub[1], MEDIDA), pt: sub[1], cor: cor('tx2') }] });
    p.por(X.caixa(R(...c), pars, { fundo: dourado ? 'accent1' : 'accent4', alfa: dourado ? 0 : 92, borda: { cor: dourado ? 'accent1' : 'accent3', w: 9525 }, raio: 16 * PX, margem: margem * PX * 0.75, ancora: 'ctr', nome: tit[0] }), 'rise', ordem, 'fundo');
  }

  for (const s of plano.slides) {
    if (s.tipo === 'fixo') {
      const sl = x.novoSlide({ slide: slidesFixos[s.n] });
      x.animar(sl, [], 'fade'); // a arte já aparece inteira: só a passagem é suave
      continue;
    }
    const sl = x.novoSlide({ layout: layoutParte(['capa', 'fim'].includes(s.tipo) ? s.tipo : 'titulo') });
    const p = pintor(sl);
    if (s.tipo === 'capa' || s.tipo === 'fim') {
      const capa = s.tipo === 'capa';
      const t = capa ? encaixe(d.titulo, LARG, 390, 60, 28) : { t: s.titulo, pt: 60 };
      p.por(reservado('body', '10', 'Etiqueta', [d.titulo.includes(d.equipe) || !capa ? marca : corta(`${marca} · ${d.equipe}`, 60)]), 'fade', 1, true);
      p.por(reservado('ctrTitle', '0', 'Título', [t.t], { sz: t.pt < 60 ? t.pt : null }), 'rise', 2, true);
      p.por(reservado('subTitle', '1', 'Subtítulo', [capa ? maiuscula(d.periodo) : 'Perguntas?']), 'fade', 4, true);
    } else desenhos[s.tipo](p, s);
    x.animar(sl, p.itens, ['capa', 'pauta'].includes(s.tipo) ? 'fade' : 'push');
  }
  return x.salvar({ titulo: d.titulo, autor: d.autor });
}

module.exports = { planejar, gerar };
