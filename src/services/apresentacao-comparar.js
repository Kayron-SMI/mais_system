// Comparativos das Apresentações: mês a mês, ano a ano, total por ano e dois períodos escolhidos.
// Tudo sai de d.painel.historico, guardado com a apresentação (as contas são de dashboards.js):
// { dia, meses: [{ mes: 'AAAA-MM', abertas, entregues, no_prazo, atrasadas, ate_dia: { os mesmos campos } }] }, do primeiro
// mês com demanda até o último lido. dia = o dia em que os dados param, se for antes do fim do mês (null = mês inteiro);
// ate_dia = as contas só até esse dia. Assim um mês pela metade é comparado com os mesmos dias dos outros, e um ano em que
// o sistema começou a ser usado no meio só entra nos meses que os dois lados têm.
// Escolhas em branco são automáticas (o mais recente) e acompanham os dados quando eles são lidos de novo.
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const CAMPOS = ['abertas', 'entregues', 'no_prazo', 'atrasadas'];
const MODOS = { meses: 'Mês a mês', anos: 'Ano a ano', totais: 'Total por ano', periodos: 'Dois períodos' };
const MEDIDAS = {
  abertas: { nome: 'Abertas', frase: 'Demandas abertas' }, entregues: { nome: 'Entregues', frase: 'Entregas' },
  no_prazo: { nome: 'Entregues no prazo', frase: 'Entregas no prazo' }, atrasadas: { nome: 'Entregues com atraso', frase: 'Entregas com atraso' },
};
const TRECHOS = { mes: 'Mês', trimestre: 'Trimestre', semestre: 'Semestre', ano: 'Ano' };
const ULTIMOS = 'ult12';

const dois = (n) => String(n).padStart(2, '0');
const anoDe = (mes) => mes.slice(0, 4);
const nomeMes = (mes) => MESES[Number(mes.slice(5, 7)) - 1];
const curto = (mes) => nomeMes(mes).slice(0, 3);
const somarMeses = (mes, n) => { const t = Number(anoDe(mes)) * 12 + Number(mes.slice(5, 7)) - 1 + n; return `${Math.floor(t / 12)}-${dois((t % 12) + 1)}`; };
const seguidos = (ini, n) => Array.from({ length: n }, (_, k) => somarMeses(ini, k));
const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// Apresentação salva antes do comparativo: só os meses do ano que ela já tinha
function historico({ painel }) {
  if (painel.historico) return painel.historico;
  const { serie } = painel;
  return serie && serie.unidade === 'mes' ? { dia: null, meses: serie.pontos.map((p) => ({ ...p, mes: p.ini.slice(0, 7) })) } : null;
}
// Séries mês a mês de dashboards.js (inteira e cortada no dia) -> o que a apresentação guarda
function montarHistorico(serie, cortada, dia) {
  const campos = (s) => Object.fromEntries(CAMPOS.map((c) => [c, s[c]]));
  const primeiro = serie.findIndex((s) => s.abertas || s.entregues);
  return primeiro < 0 ? null : { dia, meses: serie.map((s, i) => ({ mes: s.ini.slice(0, 7), ...campos(s), ...(cortada ? { ate_dia: campos(cortada[i]) } : {}) })).slice(primeiro) };
}

// ---------- Períodos ----------
// Identificador: '2026-12' (mês), '2026-T4' (trimestre), '2026-S2' (semestre), '2026' (ano)

function mesesDe(id) {
  const [, ano, tipo, n] = /^(\d{4})(?:-([TS]?)(\d{1,2}))?$/.exec(id);
  if (!n) return seguidos(`${ano}-01`, 12);
  if (!tipo) return [id];
  const q = tipo === 'T' ? 3 : 6;
  return seguidos(`${ano}-${dois((n - 1) * q + 1)}`, q);
}
const idDe = (mes, trecho) => ({ mes, trimestre: `${anoDe(mes)}-T${Math.ceil(Number(mes.slice(5)) / 3)}`, semestre: `${anoDe(mes)}-S${Math.ceil(Number(mes.slice(5)) / 6)}`, ano: anoDe(mes) })[trecho];
function nomePeriodo(id, comAno = true) {
  const [, ano, tipo, n] = /^(\d{4})(?:-([TS]?)(\d{1,2}))?$/.exec(id);
  if (!n) return ano;
  return `${tipo ? `${n}º ${tipo === 'T' ? 'trimestre' : 'semestre'}` : nomeMes(id)}${comAno ? ` de ${ano}` : ''}`;
}
// Todos os que têm dados, do mais novo para o mais antigo
const periodos = (h, trecho) => [...new Set(h.meses.map((m) => idDe(m.mes, trecho)))].reverse();

// ---------- Contas ----------

// Compara mês com mês, na posição de cada um, só onde os dois lados têm dados
function comparar(h, antes, depois, medida) {
  const m = new Map(h.meses.map((x) => [x.mes, x]));
  const ultimo = h.meses[h.meses.length - 1].mes;
  const pares = antes.map((a, k) => [a, depois[k]]).filter(([a, b]) => m.has(a) && m.has(b));
  let cortado = false;
  const [de, para] = pares.reduce(([x, y], [a, b]) => {
    const corta = !!h.dia && (a === ultimo || b === ultimo);
    if (corta) cortado = true;
    const v = (mes) => (corta ? m.get(mes).ate_dia : m.get(mes))[medida];
    return [x + v(a), y + v(b)];
  }, [0, 0]);
  return { de, para, pct: pares.length && de ? Math.round(((para - de) / de) * 100) : null, pares, cortado };
}
const total = (h, meses, medida) => h.meses.filter((x) => meses.includes(x.mes)).reduce((a, x) => a + x[medida], 0);
const variacao = (pct) => (pct === null ? '–' : `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}%`);
const verbo = (pct) => (pct > 0 ? `cresceram ${pct}%` : pct < 0 ? `caíram ${-pct}%` : 'ficaram estáveis');
// O pedaço do período comparado: '' = inteiro; 'jul a dez', 'até 30/12', 'jul a 30/12'
function pedaco(h, c, quantos) {
  if (!c.pares.length || (c.pares.length === quantos && !c.cortado)) return '';
  const lado = c.pares.map(([, b]) => b);
  const [ini, fim] = [lado[0], lado[lado.length - 1]];
  const ate = c.cortado ? `${h.dia}/${fim.slice(5)}` : curto(fim);
  return ini.slice(5) === '01' ? `até ${ate}` : ini === fim ? (c.cortado ? `até ${ate}` : curto(ini)) : `${curto(ini)} a ${ate}`;
}
const entre = (t) => (t ? ` (${t})` : '');

// ---------- O que cada comparativo mostra ----------

// Só um mês com demandas: semana a semana. A semana em andamento fica sem a variação (não dá para comparar)
function semanas({ painel: { serie } }, medida) {
  if (!serie || serie.unidade !== 'semana') return null;
  const { frase } = MEDIDAS[medida];
  const { pontos } = serie;
  const soma = pontos.reduce((a, p) => a + p[medida], 0);
  const cs = pontos.map((p, k) => { const antes = k ? pontos[k - 1][medida] : 0; return antes && !(serie.parcial && k === pontos.length - 1) ? Math.round(((p[medida] - antes) / antes) * 100) : null; });
  const k = pontos.length - (serie.parcial ? 2 : 1); // a última semana inteira
  return {
    titulo: `${frase} semana a semana`,
    grafico: { tipo: 'colunas', titulo: `${frase} por semana`, itens: pontos.map((p, i) => ({ nome: p.rotulo, n: p[medida], sub: cs[i] === null ? '' : variacao(cs[i]) })) },
    destaques: [[soma, `${frase.toLowerCase()} em ${serie.nome}`], k > 0 ? [variacao(cs[k]), `${pontos[k].completo} em relação à anterior`] : [pontos.length, 'semanas com demandas'], [Math.round(soma / pontos.length), 'por semana, em média']],
    nota: 'Por semana: ainda não há dois meses com demandas.',
  };
}

// item = { modo, medida, ano, com, trecho, de, para }. Devolve null se não há o que comparar, ou:
// { titulo, grafico: { titulo, tipo, itens, series }, destaques: [[valor, legenda]], nota }
function montar(d, item) {
  const h = historico(d);
  if (!h) return null;
  const { modo = 'meses', medida = 'abertas' } = item;
  const { frase } = MEDIDAS[medida];
  const legenda = frase.toLowerCase();
  const anos = periodos(h, 'ano');
  const ultimo = h.meses[h.meses.length - 1].mes;
  const nota = (usa) => (h.dia && usa ? `${maiuscula(nomeMes(ultimo))} até o dia ${h.dia}; a comparação usa os mesmos dias.` : '');

  if (modo === 'meses') {
    const ano = anosDosMeses(h).includes(item.ano) ? item.ano : anosDosMeses(h)[0];
    if (!ano) return semanas(d, medida);
    const lista = (ano === ULTIMOS ? seguidos(somarMeses(ultimo, -11), 12) : mesesDe(ano)).filter((m) => h.meses.some((x) => x.mes === m));
    const cs = lista.map((m) => comparar(h, [somarMeses(m, -1)], [m], medida));
    const c = cs[cs.length - 1];
    const fim = lista[lista.length - 1];
    const anterior = comparar(h, lista.map((m) => somarMeses(m, -12)), lista, medida);
    const tudo = anterior.pct !== null && anterior.pares.length === lista.length;
    const soma = total(h, lista, medida);
    const nomeAntes = ano === ULTIMOS ? 'aos 12 meses de antes' : `a ${Number(ano) - 1}`;
    const onde = ano === ULTIMOS ? 'nos últimos 12 meses' : `em ${ano}`;
    return {
      titulo: tudo ? `${frase} ${verbo(anterior.pct)} ${onde}` : c.pct !== null ? `${frase} ${verbo(c.pct)} em ${nomeMes(fim)}` : `${frase} mês a mês ${onde}`,
      grafico: { tipo: 'colunas', titulo: `${frase} mês a mês`, itens: lista.map((m, k) => ({ nome: ano === ULTIMOS ? `${curto(m)}/${m.slice(2, 4)}` : curto(m), n: total(h, [m], medida), sub: cs[k].pct === null ? '' : variacao(cs[k].pct) })) },
      destaques: [
        [soma, `${legenda} ${onde}`],
        [variacao(c.pct), `${nomeMes(fim)} em relação a ${nomeMes(somarMeses(fim, -1))}`],
        anterior.pct !== null ? [variacao(anterior.pct), `em relação ${nomeAntes}${entre(tudo && !anterior.cortado ? '' : pedaco(h, anterior, 12))}`] : [Math.round(soma / lista.length), 'por mês, em média'],
      ],
      nota: nota(fim === ultimo),
    };
  }

  if (modo === 'anos' || modo === 'totais') {
    const [ano, com] = parDeAnos(anos, modo === 'anos' ? item : {});
    if (!com) return null;
    const c = comparar(h, mesesDe(com), mesesDe(ano), medida);
    const so = pedaco(h, c, 12);
    const base = {
      titulo: c.pct === null ? `${frase}: ${com} e ${ano}` : `${frase} ${verbo(c.pct)} de ${com} para ${ano}`,
      destaques: [[variacao(c.pct), `de ${com} para ${ano}${entre(so)}`], [c.para, `${legenda} em ${ano}${entre(so)}`], [c.de, `${legenda} em ${com}${entre(so)}`]],
      nota: nota(c.cortado),
    };
    if (modo === 'totais') {
      const lista = [...anos].reverse();
      return { ...base, grafico: { tipo: 'colunas', titulo: `${frase} por ano`, itens: lista.map((a, k) => { const v = k ? comparar(h, mesesDe(lista[k - 1]), mesesDe(a), medida).pct : null; return { nome: a, n: total(h, mesesDe(a), medida), sub: v === null ? '' : variacao(v) }; }) } };
    }
    const valor = (mes) => { const x = h.meses.find((y) => y.mes === mes); return x ? x[medida] : null; };
    const itens = MESES.map((m, k) => ({ nome: m.slice(0, 3), valores: [com, ano].map((a) => valor(`${a}-${dois(k + 1)}`)) })).filter((i) => i.valores.some((v) => v !== null));
    return { ...base, grafico: { tipo: 'linhas', titulo: `${frase} por mês`, series: [com, ano], itens } };
  }

  const { trecho, de, para } = parDePeriodos(h, item);
  if (!de) return null;
  const mesmoAno = trecho !== 'ano' && anoDe(de) === anoDe(para);
  const nome = (id) => nomePeriodo(id, !mesmoAno);
  const [antes, depois] = [mesesDe(de), mesesDe(para)];
  const c = comparar(h, antes, depois, medida);
  if (!c.pares.length) return null;
  const so = antes.length > 1 ? pedaco(h, c, antes.length) : c.cortado ? `até o dia ${h.dia}` : '';
  const artigo = !['mes', 'ano'].includes(trecho);
  return {
    titulo: c.pct === null ? `${frase}: ${nome(de)} e ${nome(para)}` : `${frase} ${verbo(c.pct)} ${artigo ? 'do' : 'de'} ${nome(de)} para ${artigo ? 'o ' : ''}${nome(para)}`,
    grafico: { tipo: 'colunas', agrupado: true, titulo: `${maiuscula(nome(de))} e ${nome(para)}`, series: [de, para].map((id) => maiuscula(nome(id))),
      itens: [['abertas', 'Abertas'], ['entregues', 'Entregues'], ['no_prazo', 'No prazo'], ['atrasadas', 'Com atraso']].map(([k, n]) => { const v = comparar(h, antes, depois, k); return { nome: n, valores: [v.de, v.para] }; }) },
    destaques: [[variacao(c.pct), `${legenda}${entre(so)}`], [c.para, `em ${nome(para)}`.replace('em ', artigo ? 'no ' : 'em ')], [c.de, `em ${nome(de)}`.replace('em ', artigo ? 'no ' : 'em ')]],
    nota: nota(c.cortado),
  };
}

// ---------- Escolhas ----------

// Anos que o mês a mês pode mostrar (dois meses ou mais) e os últimos 12 meses; o primeiro é o automático
function anosDosMeses(h) {
  if (h.meses.length < 2) return [];
  const atual = anoDe(h.meses[h.meses.length - 1].mes);
  const anos = periodos(h, 'ano').filter((a) => h.meses.filter((m) => anoDe(m.mes) === a).length > 1);
  return anos[0] === atual ? [...anos, ULTIMOS] : [ULTIMOS, ...anos];
}
// O ano escolhido e o comparado: em branco, o mais novo e o anterior a ele (ou outro que tenha dados)
function parDeAnos(anos, { ano, com }) {
  const a = anos.includes(ano) ? ano : anos[0];
  const outros = anos.filter((x) => x !== a);
  return [a, outros.includes(com) ? com : outros.find((x) => x < a) || outros[0] || null];
}
function parDePeriodos(h, item) {
  const trecho = TRECHOS[item.trecho] ? item.trecho : 'mes';
  const lista = periodos(h, trecho);
  const [para, de] = parDeAnos(lista, { ano: item.para, com: item.de });
  return { trecho, de, para };
}

// O que o editor oferece. As listas vêm do mais novo para o mais antigo; o automático é o primeiro de cada uma
function opcoes(d) {
  const h = historico(d);
  const nomes = (o) => Object.entries(o).map(([id, x]) => ({ id, nome: x.nome || x }));
  return {
    modos: nomes(MODOS).map((m) => ({ ...m, tem: !!montar(d, { modo: m.id }) })), medidas: nomes(MEDIDAS), trechos: nomes(TRECHOS),
    anosDosMeses: h ? anosDosMeses(h).map((id) => ({ id, nome: id === ULTIMOS ? 'Últimos 12 meses' : id })) : [],
    periodos: Object.fromEntries(Object.keys(TRECHOS).map((t) => [t, h ? periodos(h, t).map((id) => ({ id, nome: nomePeriodo(id) })) : []])),
  };
}
// As escolhas de um item, do jeito que o sistema aceita
function normalizar(i) {
  const chave = (o, k, padrao) => (typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k) ? k : padrao);
  const periodo = (t) => (typeof t === 'string' && /^\d{4}(-(0[1-9]|1[0-2]|T[1-4]|S[12]))?$/.test(t) ? t : '');
  return { modo: chave(MODOS, i.modo, 'meses'), medida: chave(MEDIDAS, i.medida, 'abertas'), ano: i.ano === ULTIMOS ? ULTIMOS : periodo(i.ano), com: periodo(i.com), trecho: chave(TRECHOS, i.trecho, 'mes'), de: periodo(i.de), para: periodo(i.para) };
}

module.exports = { MODOS, montarHistorico, montar, opcoes, normalizar };
