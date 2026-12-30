// Editor de apresentações. O estado é a lista de slides (itens); o servidor valida, grava e devolve cada slide desenhado
// (só os que mudaram). Toda alteração passa por mudar(): guarda o passo para o Desfazer, atualiza a tela e agenda o envio.
// Os textos são editados no próprio slide: o servidor marca cada um com data-ed (o campo do item ou o texto dos dados).
(function () {
  var raiz = document.getElementById('edap');
  if (!raiz) return;
  var D = JSON.parse(document.getElementById('edap-dados').textContent);
  var URL_BASE = '/apresentacoes/' + D.id;
  var csrf = raiz.dataset.csrf;
  var $ = function (id) { return document.getElementById(id); };
  var slides = D.slides;
  var desenhos = D.desenhos; // id -> { h, paginas, auto, fora, vazio, n }
  var titulo = D.titulo;
  var versao = D.versao;
  var atual = Math.max(0, slides.findIndex(function (s) { return '#' + s.id === location.hash; }));
  var pagina = 0;
  var bloco = null; // espaço escolhido no slide livre, ou passo em Próximos passos
  var edicao = null; // texto sendo editado no slide
  var passos = []; // para desfazer
  var ultimaChave = '';
  var fotoAlvo = null;

  // ---------- Utilidades ----------
  function el(nome, atrs, filhos) {
    var no = document.createElement(nome);
    Object.keys(atrs || {}).forEach(function (k) {
      var v = atrs[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'classe') no.className = v;
      else if (k === 'texto') no.textContent = v;
      else if (k.slice(0, 2) === 'on') no.addEventListener(k.slice(2), v);
      else if (k === 'value') no.value = v;
      else if (k === 'checked') no.checked = true;
      else no.setAttribute(k, v === true ? '' : v);
    });
    [].concat(filhos || []).forEach(function (f) { if (f) no.appendChild(typeof f === 'string' ? document.createTextNode(f) : f); });
    return no;
  }
  var icone = function (n) { return el('span', { classe: 'material-symbols-outlined', 'aria-hidden': 'true', texto: n }); };
  var copia = function (o) { return JSON.parse(JSON.stringify(o)); };
  var novoId = function () { var t = ''; while (t.length < 10) t += Math.random().toString(36).slice(2); return t.slice(0, 10); };
  var avisar = function (msg, tipo) { if (window.mostrarAviso) window.mostrarAviso(msg, tipo || 'ok'); };
  function pedir(rota, corpo) {
    var arquivo = corpo instanceof FormData;
    var cab = { 'x-csrf-token': csrf, 'x-resposta': 'json' };
    if (!arquivo) cab['Content-Type'] = 'application/json';
    return fetch(URL_BASE + rota, { method: 'POST', credentials: 'same-origin', headers: cab, body: arquivo ? corpo : JSON.stringify(corpo) }).then(function (r) {
      return r.json().catch(function () { return { ok: false, erro: r.status === 403 ? 'Sua sessão terminou. Entre de novo em outra aba e volte aqui.' : 'O servidor não respondeu como esperado.' }; }).then(function (j) { j.status = r.status; return j; });
    });
  }

  // Slide em miniatura: desenhado grande e reduzido por escala, pela largura do lugar (uma medida para a lista toda)
  function mini(html) {
    var no = el('span', { classe: 'edap-mini', 'aria-hidden': 'true' }, [el('div', { classe: 'slide' })]);
    no.firstElementChild.innerHTML = html || '';
    return no;
  }
  function escalar(area) {
    var medir = function () { var m = Array.prototype.find.call(area.querySelectorAll('.edap-mini'), function (x) { return x.clientWidth; }); if (m) area.style.setProperty('--mini', m.clientWidth / 960); };
    new ResizeObserver(medir).observe(area);
    return medir;
  }

  // ---------- Salvar ----------
  var timer = null;
  var enviando = null; // promessa do envio em andamento
  var pendente = false;
  var parado = false; // alterada em outra aba: não salva mais
  function status(ic, texto, classe) {
    var s = $('edap-status');
    s.className = 'editor-status ' + (classe || '');
    s.textContent = '';
    s.appendChild(icone(ic));
    s.appendChild(el('span', { texto: texto }));
    s.title = texto;
  }
  function agendar(ms) {
    if (parado) return;
    pendente = true;
    status('sync', 'Salvando…');
    clearTimeout(timer);
    timer = setTimeout(salvar, ms || 0);
  }
  function salvar() {
    clearTimeout(timer);
    if (enviando) return enviando.then(function () { return pendente ? salvar() : true; });
    if (!pendente) return Promise.resolve(!parado);
    pendente = false;
    var conhecidos = {};
    slides.forEach(function (s) { if (desenhos[s.id] && desenhos[s.id].paginas) conhecidos[s.id] = desenhos[s.id].h; });
    enviando = pedir('/slides', { titulo: titulo, slides: slides, versao: versao, conhecidos: conhecidos }).then(function (j) {
      enviando = null;
      if (!j.ok) {
        if (j.status === 409 || j.status === 404) {
          parado = true;
          status('error', j.erro, 'erro');
          avisar(j.erro, 'erro');
          return false;
        }
        throw new Error(j.erro);
      }
      versao = j.versao;
      receber(j.desenhos);
      if (!pendente) status('cloud_done', 'Salvo');
      return true;
    }).catch(function (e) {
      enviando = null;
      pendente = true;
      status('cloud_off', (e.name === 'TypeError' ? 'Sem conexão.' : e.message) + ' Tentando de novo…', 'erro');
      clearTimeout(timer);
      timer = setTimeout(salvar, 5000);
      return false;
    });
    return enviando;
  }
  function receber(novos) {
    Object.keys(novos).forEach(function (id) {
      var n = novos[id];
      var mudou = !!n.paginas;
      if (!mudou) n.paginas = desenhos[id].paginas;
      desenhos[id] = n;
      var li = lista.querySelector('[data-id="' + id + '"]');
      if (li) pintarTira(li, mudou);
    });
    numerar();
    if (novos[slides[atual].id]) palco._html = null; // o que foi digitado no slide dá lugar ao desenho novo
    mostrarSlide();
  }
  window.addEventListener('beforeunload', function (e) { if ((pendente || enviando) && !parado) { e.preventDefault(); e.returnValue = ''; } });

  // Toda alteração. chave: digitações seguidas no mesmo campo viram um passo só do Desfazer
  function mudar(fn, chave, espera) {
    if (edicao && chave !== edicao.sessao) terminar(); // mudou por outro botão: fecha o texto aberto antes
    if (!chave || chave !== ultimaChave) {
      passos.push(JSON.stringify({ slides: slides, titulo: titulo, atual: atual }));
      if (passos.length > 60) passos.shift();
      $('edap-desfazer').disabled = false;
    }
    ultimaChave = chave || '';
    fn();
    agendar(espera);
  }
  function desfazer() {
    if (!passos.length) return;
    var p = JSON.parse(passos.pop());
    slides = p.slides; titulo = p.titulo; atual = Math.min(p.atual, slides.length - 1);
    ultimaChave = '';
    edicao = null;
    palco._html = null;
    $('edap-titulo').value = titulo;
    $('edap-desfazer').disabled = !passos.length;
    bloco = null;
    tudo();
    agendar();
  }
  $('edap-desfazer').addEventListener('click', desfazer);
  $('edap-titulo').addEventListener('input', function () { var v = this.value; mudar(function () { titulo = v; }, 'titulo', 500); });
  $('edap-titulo').addEventListener('change', function () { if (!this.value.trim()) { this.value = D.titulo; titulo = D.titulo; agendar(); } });

  // ---------- Lista de slides ----------
  var lista = $('edap-lista');
  var medirLista = escalar(lista);
  function nome(s) {
    var d = desenhos[s.id];
    return s.titulo || (d && d.auto) || D.tipos[s.tipo].nome;
  }
  function pintarTira(li, desenhar) {
    var s = slides.find(function (x) { return x.id === li.dataset.id; });
    var d = desenhos[s.id];
    if (desenhar) li.querySelector('.edap-tira .slide').innerHTML = d && d.paginas && d.paginas.length ? d.paginas[0] : '';
    li.title = nome(s);
    li.classList.toggle('fora', !!(s.oculto || (d && d.fora)));
    var selo = li.querySelector('.edap-selo');
    selo.textContent = s.oculto ? 'Oculto' : d && d.vazio ? (s.tipo === 'blocos' ? 'Vazio' : 'Sem dados') : d && d.n > 1 ? d.n + ' slides' : '';
    selo.hidden = !selo.textContent;
    li.querySelector('.edap-tira').setAttribute('aria-label', nome(s) + (selo.textContent ? ', ' + selo.textContent : ''));
  }
  function numerar() {
    var n = 1;
    slides.forEach(function (s, i) {
      var li = lista.children[i];
      var d = desenhos[s.id];
      var fora = s.oculto || (d && d.fora);
      li.querySelector('.edap-n').textContent = fora ? '–' : n;
      if (!fora) n += d ? d.n : 1;
    });
  }
  // Pastas: slides seguidos da mesma parte da pauta. A primeira linha de cada pasta leva o botão que a recolhe
  var CHAVE_PASTAS = 'edap-pastas-' + D.id;
  var recolhidas = {};
  try { recolhidas = JSON.parse(sessionStorage.getItem(CHAVE_PASTAS)) || {}; } catch (e) { /* sem armazenamento */ }
  function pastas() {
    var r = [];
    var teve = false;
    slides.forEach(function (s, i) {
      var ultima = r[r.length - 1];
      if (ultima && ultima.parte === s.parte) { ultima.n += 1; return; }
      r.push({ parte: s.parte, de: i, n: 1, nome: s.parte || (teve ? '' : 'Abertura') });
      if (s.parte) teve = true;
    });
    r.forEach(function (g, k) { if (!g.nome) g.nome = k === r.length - 1 ? 'Encerramento' : 'Outros slides'; });
    return r;
  }
  function arrumarPastas() {
    var grupos = pastas();
    var chave = JSON.stringify(grupos.map(function (g) { return [g.nome, g.n, !!recolhidas[g.nome]]; }));
    if (lista._pastas === chave) return;
    lista._pastas = chave;
    lista.querySelectorAll('.edap-pasta').forEach(function (x) { x.remove(); });
    grupos.forEach(function (g) {
      var fechada = grupos.length > 1 && !!recolhidas[g.nome];
      for (var i = g.de; i < g.de + g.n; i += 1) { lista.children[i].classList.toggle('recolhido', fechada); lista.children[i].classList.toggle('abre-pasta', i === g.de && grupos.length > 1); }
      if (grupos.length < 2) return;
      lista.children[g.de].prepend(el('button', { type: 'button', classe: 'edap-pasta', 'aria-expanded': String(!fechada), title: g.nome, onclick: function (e) {
        e.stopPropagation();
        recolhidas[g.nome] = !fechada;
        guardarPastas();
        arrumarPastas();
        var li = lista.children[g.de];
        li.querySelector('.edap-pasta').focus();
        medirLista();
      } }, [icone(fechada ? 'folder' : 'folder_open'), el('span', { texto: g.nome }), el('small', { texto: String(g.n) })]));
    });
  }
  function guardarPastas() { try { sessionStorage.setItem(CHAVE_PASTAS, JSON.stringify(recolhidas)); } catch (e) { /* sem armazenamento */ } }
  function montarLista() {
    var topo = lista.scrollTop;
    lista.textContent = '';
    slides.forEach(function (s) {
      var li = el('li', { 'data-id': s.id, draggable: 'true' }, [el('span', { classe: 'edap-n', 'aria-hidden': 'true' }), el('button', { type: 'button', classe: 'edap-tira' }, [mini(''), el('span', { classe: 'edap-selo' })])]);
      lista.appendChild(li);
      pintarTira(li, true);
    });
    lista._pastas = '';
    arrumarPastas();
    numerar();
    marcar();
    medirLista();
    lista.scrollTop = topo;
  }
  function marcar() {
    Array.prototype.forEach.call(lista.children, function (li, i) {
      li.classList.toggle('ativo', i === atual);
      li.querySelector('.edap-tira').setAttribute('aria-current', i === atual ? 'true' : 'false');
    });
  }
  function escolher(i, foco) {
    terminar();
    atual = Math.max(0, Math.min(i, slides.length - 1));
    pagina = 0;
    bloco = null;
    ultimaChave = '';
    marcar();
    mostrarSlide();
    montarContexto();
    var li = lista.children[atual];
    if (li.classList.contains('recolhido')) { pastas().forEach(function (g) { if (atual >= g.de && atual < g.de + g.n) recolhidas[g.nome] = false; }); guardarPastas(); arrumarPastas(); }
    li.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (foco) li.querySelector('.edap-tira').focus();
    history.replaceState(null, '', '#' + slides[atual].id);
  }
  function tudo() { montarLista(); escolher(atual); }

  lista.addEventListener('click', function (e) { var li = e.target.closest('li'); if (li) escolher(Array.prototype.indexOf.call(lista.children, li)); });
  lista.addEventListener('keydown', function (e) {
    var passo = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
    if (passo) { e.preventDefault(); if (e.altKey) mover(atual, atual + passo, true); else escolher(atual + passo, true); }
    if (e.key === 'Delete') { e.preventDefault(); agir('excluir'); lista.children[atual].querySelector('.edap-tira').focus(); }
  });

  // Arrastar para mudar a ordem
  var arrastado = null;
  function soltos() { lista.querySelectorAll('.antes, .depois, .arrastando').forEach(function (x) { x.classList.remove('antes', 'depois', 'arrastando'); }); }
  lista.addEventListener('dragstart', function (e) {
    var li = e.target.closest('li');
    if (!li) return;
    arrastado = li;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', li.dataset.id);
    li.classList.add('arrastando');
  });
  function alvoDe(e) {
    var li = e.target.closest('#edap-lista > li');
    if (!li) return null;
    var r = li.getBoundingClientRect();
    var deitada = getComputedStyle(lista).display === 'flex';
    return { li: li, depois: deitada ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2 };
  }
  lista.addEventListener('dragover', function (e) {
    if (!arrastado) return;
    e.preventDefault();
    var a = alvoDe(e);
    lista.querySelectorAll('.antes, .depois').forEach(function (x) { x.classList.remove('antes', 'depois'); });
    if (a && a.li !== arrastado) a.li.classList.add(a.depois ? 'depois' : 'antes');
  });
  lista.addEventListener('drop', function (e) {
    if (!arrastado) return;
    e.preventDefault();
    var a = alvoDe(e);
    var itens = Array.prototype.slice.call(lista.children);
    var de = itens.indexOf(arrastado);
    if (a && a.li !== arrastado) { var para = itens.indexOf(a.li) + (a.depois ? 1 : 0); mover(de, para > de ? para - 1 : para); }
    soltos();
    arrastado = null;
  });
  lista.addEventListener('dragend', function () { soltos(); arrastado = null; });

  var SEM_PARTE = ['capa', 'fixo', 'pauta', 'fim'];
  function mover(de, para, foco) {
    if (para < 0 || para >= slides.length || de === para) return;
    mudar(function () {
      var s = slides.splice(de, 1)[0];
      slides.splice(para, 0, s);
      // Entrou no meio de outra pasta: passa a ser dela
      var vizinhos = [slides[para - 1], slides[para + 1]].filter(Boolean);
      if (SEM_PARTE.indexOf(s.tipo) >= 0 || vizinhos.some(function (v) { return v.parte === s.parte; })) return;
      var com = vizinhos.filter(function (v) { return v.parte; });
      if (com.length) s.parte = com[0].parte;
    });
    montarLista();
    escolher(para, foco);
  }
  function inserir(novos, desenhosNovos) {
    var onde = atual + 1;
    if (slides.length + novos.length > D.limites.slides) { avisar('Cada apresentação pode ter até ' + D.limites.slides + ' slides.', 'erro'); return; }
    mudar(function () { Array.prototype.splice.apply(slides, [onde, 0].concat(novos)); });
    novos.forEach(function (s, i) { if (desenhosNovos && desenhosNovos[i]) desenhos[s.id] = desenhosNovos[i]; });
    montarLista();
    escolher(onde);
  }
  function agir(acao) {
    var s = slides[atual];
    if (acao === 'subir') mover(atual, atual - 1);
    if (acao === 'descer') mover(atual, atual + 1);
    if (acao === 'duplicar') { var c = copia(s); c.id = novoId(); inserir([c], [Object.assign({}, desenhos[s.id])]); }
    if (acao === 'ocultar') { mudar(function () { s.oculto = !s.oculto; }); pintarTira(lista.children[atual]); numerar(); mostrarSlide(); }
    if (acao === 'excluir') {
      if (slides.length === 1) { avisar('A apresentação precisa ter pelo menos um slide.', 'erro'); return; }
      mudar(function () { slides.splice(atual, 1); });
      montarLista();
      escolher(Math.min(atual, slides.length - 1));
    }
  }
  $('edap-ferramentas').addEventListener('click', function (e) { var b = e.target.closest('[data-acao]'); if (b) agir(b.dataset.acao); });

  // ---------- Slide no meio ----------
  var palco = $('edap-slide');
  function mostrarSlide() {
    if (edicao) return; // não mexe no slide enquanto a pessoa digita nele
    var s = slides[atual];
    var d = desenhos[s.id];
    var paginas = (d && d.paginas) || [];
    pagina = Math.min(pagina, Math.max(0, paginas.length - 1));
    var html = paginas[pagina] || '';
    if (palco._html !== html) { palco.innerHTML = html; palco._html = html; focaveis(); }
    palco.classList.toggle('sem-dados', !html);
    var pg = $('edap-paginas');
    pg.hidden = paginas.length < 2;
    $('edap-pagina').textContent = (pagina + 1) + ' / ' + paginas.length;
    var aviso = $('edap-aviso');
    aviso.textContent = s.oculto ? 'Oculto na apresentação' : d && d.vazio ? (s.tipo === 'blocos' ? 'Vazio: não aparece na apresentação' : s.tipo === 'comparativo' ? 'Não há outro período para comparar: não aparece' : 'Sem dados neste período: não aparece') : '';
    aviso.hidden = !aviso.textContent;
    var f = $('edap-ferramentas');
    f.querySelector('[data-acao="subir"]').disabled = atual === 0;
    f.querySelector('[data-acao="descer"]').disabled = atual === slides.length - 1;
    var oc = f.querySelector('[data-acao="ocultar"]');
    oc.title = s.oculto ? 'Mostrar slide' : 'Ocultar slide';
    oc.setAttribute('aria-label', oc.title);
    oc.firstElementChild.textContent = s.oculto ? 'visibility_off' : 'visibility';
    marcarBloco();
  }
  function marcarBloco() {
    palco.querySelectorAll('.escolhido').forEach(function (x) { x.classList.remove('escolhido'); });
    palco.querySelectorAll('.edap-tipos').forEach(function (x) { x.remove(); });
    if (bloco === null) return;
    palco.querySelectorAll('[data-bloco="' + bloco + '"]').forEach(function (x) { x.classList.add('escolhido'); });
    // Espaço vazio: os botões do que pode entrar aparecem nele mesmo
    var vazio = palco.querySelector('.s-vazio[data-bloco="' + bloco + '"]');
    var b = (slides[atual].blocos || [])[bloco];
    if (vazio && b && b.tipo === 'vazio') vazio.appendChild(botoesDeTipo(b));
  }
  // Textos e espaços também pelo teclado: Tab chega neles e Enter abre
  function focaveis() {
    palco.querySelectorAll('[data-ed], .s-vazio').forEach(function (x) { x.setAttribute('tabindex', '0'); x.setAttribute('role', 'button'); });
  }
  $('edap-paginas').addEventListener('click', function (e) {
    var b = e.target.closest('[data-pagina]');
    if (!b) return;
    terminar();
    var n = desenhos[slides[atual].id].paginas.length;
    pagina = (pagina + Number(b.dataset.pagina) + n) % n;
    bloco = null;
    mostrarSlide();
    montarContexto();
  });

  function abrirNoSlide(alvo, x, y) {
    if (edicao && edicao.no.contains(alvo)) return;
    if (alvo.closest('.edap-tipos')) return;
    var no = alvo.closest('[data-bloco]');
    var texto = alvo.closest('[data-ed]');
    terminar();
    var i = no ? Number(no.dataset.bloco) : null;
    if (i !== bloco) { bloco = i; marcarBloco(); montarContexto(); }
    if (texto) { editar(texto, x, y); return; }
    var b = i === null ? null : (slides[atual].blocos || [])[i];
    if (b && b.tipo === 'foto' && !b.foto) escolherFotos(i);
  }
  palco.addEventListener('click', function (e) { abrirNoSlide(e.target, e.clientX, e.clientY); });
  palco.addEventListener('keydown', function (e) {
    if (edicao || (e.key !== 'Enter' && e.key !== ' ') || e.target.closest('button')) return;
    e.preventDefault();
    abrirNoSlide(e.target);
  });
  function escolherBloco(i) { bloco = i; marcarBloco(); montarContexto(); }
  // Clique fora do slide e da barra: solta o que estava escolhido
  document.querySelector('.edap-area').addEventListener('click', function (e) { if (e.target === this) { terminar(); if (bloco !== null) escolherBloco(null); } });

  // ---------- Editar um texto no próprio slide ----------
  var MAIOR = { titulo: 'titulo', sub: 'sub', parte: 'parte', pauta: 'parte' };
  function campoDe(ed, s) {
    if (ed.k === 'bloco') return { o: s.blocos[ed.i], c: ed.c, max: { titulo: D.limites.tituloBloco, texto: D.limites.texto, legenda: D.limites.legenda }[ed.c] };
    if (ed.k === 'passo') return { o: s.passos[ed.i], c: ed.c, max: ed.c === 'titulo' ? D.limites.passoTitulo : D.limites.passoDetalhe };
    return { o: s, c: ed.k, max: D.limites[MAIOR[ed.k]] };
  }
  // Devolve { valor, auto, max, por(valor) }; auto = o texto que o sistema põe quando o campo fica em branco
  function acesso(ed, s, mostrado) {
    if (ed.k === 'dado') {
      var pg = pagina;
      var igual = function (t) { return t.pg === pg && t.onde === ed.onde && t.n === ed.n && t.de === ed.de; };
      var ja = (s.trocas || []).find(igual);
      return { valor: ja ? ja.para : ed.de.trim(), auto: ed.de.trim(), max: 300, por: function (v) {
        s.trocas = (s.trocas || []).filter(function (t) { return !igual(t); });
        if (v && v !== ed.de.trim()) s.trocas.push({ pg: pg, onde: ed.onde, n: ed.n, de: ed.de, para: v });
      } };
    }
    if (ed.k === 'parte' || ed.k === 'pauta') { // o nome da parte é o mesmo em todos os slides dela (e na pauta)
      var nome = ed.k === 'pauta' ? ed.de : s.parte;
      var delas = nome ? slides.filter(function (x) { return x.parte === nome; }) : [s];
      return { valor: nome, auto: ed.k === 'pauta' ? nome : '', max: D.limites.parte, por: function (v) { delas.forEach(function (x) { x.parte = v; }); arrumarPastas(); } };
    }
    var c = campoDe(ed, s);
    var auto = c.o[c.c] ? '' : mostrado;
    if (ed.k === 'titulo') auto = (desenhos[s.id] || {}).auto || '';
    return { valor: c.o[c.c] || auto, auto: auto, max: c.max, por: function (v) { c.o[c.c] = v === auto ? '' : v; } };
  }
  // innerText só onde há linhas: ele devolve em maiúsculas o que o estilo mostra assim (etiquetas)
  var texto = function (no) { return no.nodeName === 'INPUT' ? no.value : (no.getAttribute('aria-multiline') ? no.innerText : no.textContent).replace(/\u00a0/g, ' ').replace(/\n$/, ''); };

  function editar(no, x, y) {
    var s = slides[atual];
    var chave = no.getAttribute('data-ed');
    var ed = JSON.parse(chave);
    var fantasma = no.hasAttribute('data-fantasma');
    var a = acesso(ed, s, fantasma ? '' : no.textContent.trim());
    var linhas = ed.k === 'bloco' && ed.c === 'texto';
    var desenho = null; // texto de gráfico (SVG): uma caixa por cima
    var alvo = no;
    if (no.namespaceURI.indexOf('svg') >= 0) {
      var r = no.getBoundingClientRect();
      var base = palco.getBoundingClientRect();
      desenho = no;
      alvo = el('input', { classe: 'edap-no-grafico', value: a.valor, 'aria-label': 'Texto do gráfico' });
      alvo.style.left = Math.max(0, Math.min(r.left - base.left - 6, base.width - 176)) + 'px';
      alvo.style.top = r.top - base.top - 5 + 'px';
      alvo.style.width = Math.max(170, r.width + 28) + 'px';
      alvo.style.height = r.height + 10 + 'px';
      no.style.opacity = 0;
      palco.appendChild(alvo);
    } else {
      Array.prototype.forEach.call(palco.querySelectorAll('[data-ed]'), function (o) { if (o !== no && o.getAttribute('data-ed') === chave) (o.closest('p') || o).remove(); });
      no.removeAttribute('data-fantasma');
      no.removeAttribute('role');
      no.textContent = fantasma ? '' : a.valor;
      no.setAttribute('contenteditable', 'plaintext-only');
      if (no.contentEditable !== 'plaintext-only') no.setAttribute('contenteditable', 'true');
      no.setAttribute('role', 'textbox');
      if (linhas) no.setAttribute('aria-multiline', 'true');
    }
    alvo.spellcheck = true;
    alvo.classList.add('edap-digitando');
    edicao = { no: alvo, desenho: desenho, mudou: false, sessao: 'ed' + novoId(), acesso: a, linhas: linhas };
    alvo.focus();
    if (alvo.nodeName === 'INPUT') alvo.select();
    else {
      var sel = window.getSelection();
      var onde = document.caretRangeFromPoint && x !== undefined && a.valor.length > 8 && a.valor !== a.auto ? document.caretRangeFromPoint(x, y) : null;
      if (onde && no.contains(onde.startContainer)) { sel.removeAllRanges(); sel.addRange(onde); } else sel.selectAllChildren(no);
    }
  }
  function digitou() {
    var e = edicao;
    if (!e) return;
    var v = texto(e.no);
    if (!e.linhas) v = v.replace(/\s*\n\s*/g, ' ');
    if (v.length > e.acesso.max) {
      v = v.slice(0, e.acesso.max);
      if (e.no.nodeName === 'INPUT') e.no.value = v; else { e.no.textContent = v; window.getSelection().selectAllChildren(e.no); window.getSelection().collapseToEnd(); }
    }
    e.mudou = true;
    mudar(function () { e.acesso.por(v.trim()); }, e.sessao, 500);
  }
  palco.addEventListener('input', digitou);
  // Colar sempre como texto simples
  palco.addEventListener('paste', function (e) {
    if (!edicao || edicao.no.contentEditable === 'plaintext-only' || edicao.no.nodeName === 'INPUT') return;
    e.preventDefault();
    document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
  });
  // Fecha a edição. Mudou: o texto digitado fica até o desenho novo chegar; não mudou: volta o desenho de antes
  function terminar() {
    var e = edicao;
    if (!e) return;
    edicao = null;
    e.no.classList.remove('edap-digitando');
    if (e.no.nodeName !== 'INPUT') e.no.removeAttribute('contenteditable');
    if (e.mudou && !parado) {
      if (e.desenho) { e.desenho.textContent = texto(e.no) || e.acesso.auto; e.desenho.style.opacity = ''; e.no.remove(); }
      agendar();
      return;
    }
    palco._html = null;
    mostrarSlide();
  }
  palco.addEventListener('focusout', function (e) { if (edicao && e.target === edicao.no) { var minha = edicao; setTimeout(function () { if (edicao === minha && document.activeElement !== minha.no && document.hasFocus()) terminar(); }); } });
  palco.addEventListener('keydown', function (e) {
    if (!edicao) return;
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (edicao.mudou) desfazer(); else terminar();
    } else if (e.key === 'Enter' && !(edicao.linhas && !e.ctrlKey && !e.metaKey)) {
      e.preventDefault();
      terminar();
    } else if (e.key === 'Tab') { // vai para o texto seguinte
      e.preventDefault();
      var todos = Array.prototype.slice.call(palco.querySelectorAll('[data-ed]')).filter(function (n) { return n.getClientRects().length; });
      var i = todos.indexOf(edicao.desenho || edicao.no) + (e.shiftKey ? -1 : 1);
      if (!edicao.mudou) { // o slide volta ao desenho de antes: acha o mesmo lugar nele
        var qual = todos[i] && todos[i].getAttribute('data-ed');
        terminar();
        todos = Array.prototype.filter.call(palco.querySelectorAll('[data-ed]'), function (n) { return n.getAttribute('data-ed') === qual; });
        i = 0;
      } else terminar();
      if (todos[i]) abrirNoSlide(todos[i]);
    }
  });

  // ---------- Barra em cima do slide: muda com o que está escolhido ----------
  var contexto = $('edap-contexto');
  function opcao(ic, dica, ativo, fazer) {
    return el('button', { type: 'button', classe: 'icone-botao escuro', title: dica, 'aria-label': dica, 'aria-pressed': ativo === null ? null : String(!!ativo), onclick: fazer }, [icone(ic)]);
  }
  function escolha(obj, prop, rotulo, opcoes, muda) {
    var no = el('select', { 'aria-label': rotulo, title: rotulo, onchange: function () { mudar(function () { obj[prop] = no.value; if (muda) muda(); }); montarContexto(); } },
      opcoes.map(function (o) { return el('option', { value: o.id, texto: o.nome + (o.tem === false ? ' (sem dados)' : '') }); }));
    no.value = obj[prop];
    return no;
  }
  var trocar = function (obj, prop, valor) { return function () { mudar(function () { obj[prop] = valor; }); montarContexto(); }; };
  function botaoDemandas(rotulo, op) {
    return el('button', { type: 'button', classe: 'botao secundario', onclick: function () {
      window.abrirSeletor(Object.assign({ titulo: 'Demandas da apresentação', fonte: { colunas: ['Demanda', 'Nº', 'Atendente', 'Situação'], itens: D.demandas } }, op()));
    } }, [icone('search'), rotulo]);
  }
  var NOVO = { texto: { titulo: '', texto: '' }, foto: { foto: null, modo: 'preencher', foco: 'centro', legenda: '' }, numero: { numero: 'entregues', legenda: '' }, grafico: { grafico: 'situacao' }, lista: { lista: 'pendentes', titulo: '', demandas: [] }, vazio: {} };
  var ICONES = { texto: 'notes', foto: 'image', numero: 'pin', grafico: 'bar_chart', lista: 'table_rows' };
  function botoesDeTipo(b) {
    var i = bloco;
    return el('span', { classe: 'edap-tipos', role: 'group', 'aria-label': 'O que entra aqui' }, D.blocos.filter(function (o) { return ICONES[o.id]; }).map(function (o) {
      return opcao(ICONES[o.id], o.nome, b.tipo === o.id, function (e) {
        e.stopPropagation();
        if (b.tipo === o.id) return;
        mudar(function () { var s = slides[atual]; s.blocos[i] = Object.assign({ tipo: o.id }, copia(NOVO[o.id])); if (s.trocas) s.trocas = []; });
        montarContexto();
        if (o.id === 'foto') escolherFotos(i);
      });
    }));
  }
  var risco = function () { return el('i', { classe: 'edap-risco' }); };
  function daCaixa(b, i) {
    var r = [botoesDeTipo(b)];
    if (b.tipo !== 'vazio') r.push(risco());
    if (b.tipo === 'foto') {
      r.push(opcao('add_photo_alternate', b.foto ? 'Trocar foto' : 'Escolher foto', null, function () { escolherFotos(i); }));
      if (b.foto) {
        r.push(opcao('fit_screen', 'Mostrar a foto inteira', b.modo === 'inteira', trocar(b, 'modo', b.modo === 'inteira' ? 'preencher' : 'inteira')));
        if (b.modo !== 'inteira') r.push(escolha(b, 'foco', 'O que não pode ser cortado', [{ id: 'centro', nome: 'Centro' }, { id: 'inicio', nome: 'Topo ou esquerda' }, { id: 'fim', nome: 'Base ou direita' }]));
        var leg = el('input', { classe: 'edap-legenda', maxlength: D.limites.legenda, value: b.legenda || '', placeholder: 'Legenda', 'aria-label': 'Legenda da foto', autocomplete: 'off', oninput: function () { mudar(function () { b.legenda = leg.value; }, slides[atual].id + 'leg' + i, 450); } });
        r.push(leg);
      }
    }
    if (b.tipo === 'numero') r.push(escolha(b, 'numero', 'Número', D.numeros));
    if (b.tipo === 'grafico') r.push(escolha(b, 'grafico', 'Gráfico', D.graficos));
    if (b.tipo === 'lista') {
      r.push(escolha(b, 'lista', 'Demandas', D.listas));
      if (b.lista === 'escolhidas') r.push(botaoDemandas(String((b.demandas || []).length), function () { return { multiplo: true, selecionados: b.demandas || [], aoConfirmar: function (ids) { mudar(function () { b.demandas = ids.map(Number).slice(0, D.limites.escolhidas); }); montarContexto(); } }; }));
    }
    if (b.tipo === 'texto' || b.tipo === 'numero') r.push(opcao('format_color_fill', 'Fundo dourado', b.destaque, trocar(b, 'destaque', !b.destaque)));
    if (b.tipo !== 'vazio') r.push(opcao('backspace', 'Esvaziar este espaço', null, function () { mudar(function () { slides[atual].blocos[i] = { tipo: 'vazio' }; }); montarContexto(); }));
    return r;
  }
  function botaoDivisao(s) {
    var desenhoDe = function (l) { return '<svg viewBox="0 0 1664 546" aria-hidden="true">' + l.caixas.map(function (c) { return '<rect x="' + c[0] + '" y="' + c[1] + '" width="' + c[2] + '" height="' + c[3] + '" rx="30"/>'; }).join('') + '</svg>'; };
    var d = el('details', { classe: 'menu-pontos edap-divisao' }, [
      el('summary', { classe: 'botao secundario', title: 'Divisão do slide' }, [icone('space_dashboard'), 'Divisão']),
      el('div', { classe: 'menu-pontos-lista edap-layouts' }, D.layouts.map(function (l) {
        var b = el('button', { type: 'button', title: l.nome, 'aria-label': l.nome, 'aria-pressed': String(l.id === s.layout), onclick: function () {
          mudar(function () {
            s.layout = l.id;
            var tipo = s.blocos.every(function (x) { return x.tipo === 'foto'; }) ? 'foto' : 'vazio';
            while (s.blocos.length < l.caixas.length) s.blocos.push(Object.assign({ tipo: tipo }, copia(NOVO[tipo])));
          });
          bloco = null;
          montarContexto();
        } });
        b.innerHTML = desenhoDe(l);
        return b;
      })),
    ]);
    return d;
  }
  // Comparativo: em branco = o mais recente (acompanha os dados); a lista mostra o que está valendo
  function doComparativo(s) {
    var C = D.comparar;
    var tem = function (lista, id) { return lista.some(function (o) { return o.id === id; }); };
    var zerar = function () { s.ano = s.com = s.de = s.para = ''; s.trocas = []; };
    var r = [escolha(s, 'modo', 'Comparar', C.modos, zerar), escolha(s, 'medida', 'O que contar', C.medidas)];
    // Dois lados (anos ou períodos): o comparado é o anterior ao escolhido, se a pessoa não disser outro
    var lados = function (lista, novo, velho) {
      var v = {};
      v.novo = tem(lista, s[novo]) ? s[novo] : (lista[0] || {}).id;
      var outros = lista.filter(function (o) { return o.id !== v.novo; });
      v.velho = tem(outros, s[velho]) ? s[velho] : ((outros.filter(function (o) { return o.id < v.novo; })[0] || outros[0]) || {}).id;
      if (!outros.length) return;
      r.push(escolha(v, 'velho', 'Comparar', outros, function () { s[velho] = v.velho; s[novo] = v.novo; }), el('span', { classe: 'edap-com', texto: 'com' }),
        escolha(v, 'novo', 'Com', lista, function () { s[novo] = v.novo; if (s[velho] === v.novo) s[velho] = ''; }));
    };
    if (s.modo === 'meses' && C.anosDosMeses.length) {
      var v = { ano: tem(C.anosDosMeses, s.ano) ? s.ano : C.anosDosMeses[0].id };
      r.push(escolha(v, 'ano', 'Período', C.anosDosMeses, function () { s.ano = v.ano; }));
    }
    if (s.modo === 'anos') lados(C.periodos.ano, 'ano', 'com');
    if (s.modo === 'periodos') { r.push(escolha(s, 'trecho', 'Tamanho do período', C.trechos, function () { s.de = s.para = ''; })); lados(C.periodos[s.trecho], 'para', 'de'); }
    return r;
  }
  function doSlide(s) {
    if (s.tipo === 'fixo') return [el('span', { classe: 'edap-dica' }, [icone('lock'), 'Slide da empresa'])];
    if (s.tipo === 'blocos') return [botaoDivisao(s)];
    if (s.tipo === 'proximos') return [s.passos.length < 4 ? el('button', { type: 'button', classe: 'botao secundario', onclick: function () { mudar(function () { s.passos.push({ titulo: 'Novo passo', detalhe: '' }); }); montarContexto(); } }, [icone('add'), 'Passo']) : null];
    if (s.tipo === 'comparativo') return doComparativo(s);
    if (s.tipo === 'barras') return [escolha(s, 'campo', 'Demandas por', D.barras)];
    if (s.tipo === 'quebras') {
      var par = { a: s.chaves[0], b: s.chaves[1] || '' };
      var junta = function () { s.chaves = [par.a, par.b].filter(function (x, i, l) { return x && l.indexOf(x) === i; }); };
      return [escolha(par, 'a', 'Primeiro gráfico', D.quebras, junta), escolha(par, 'b', 'Segundo gráfico', [{ id: '', nome: 'Nenhum' }].concat(D.quebras), junta)];
    }
    if (s.tipo === 'lista') {
      var g = D.por.find(function (x) { return x.id === s.por; }).grupos;
      return [escolha(s, 'por', 'Separar por', D.por, function () { s.grupo = ''; }),
        g.length ? escolha(s, 'grupo', 'Mostrar', [{ id: '', nome: 'Todos' }].concat(g.concat(s.grupo && g.indexOf(s.grupo) < 0 ? [s.grupo] : []).map(function (n) { return { id: n, nome: n }; }))) : null];
    }
    if (s.tipo === 'ficha') return [botaoDemandas('Trocar demanda', function () { return { selecionados: s.demanda ? [s.demanda] : [], aoConfirmar: function (ids) { if (ids.length) mudar(function () { s.demanda = Number(ids[0]); s.trocas = []; }); } }; })];
    return [];
  }
  function montarContexto() {
    var s = slides[atual];
    contexto.textContent = '';
    var itens;
    if (s.tipo === 'blocos' && bloco !== null && s.blocos[bloco]) itens = daCaixa(s.blocos[bloco], bloco);
    else if (s.tipo === 'proximos' && bloco !== null && s.passos[bloco] && s.passos.length > 1) {
      var i = bloco;
      itens = [el('button', { type: 'button', classe: 'botao-texto perigo', onclick: function () { edicao = null; mudar(function () { s.passos.splice(i, 1); }); bloco = null; montarContexto(); } }, [icone('delete'), 'Tirar passo ' + (i + 1)])];
    } else itens = doSlide(s);
    itens.forEach(function (x) { if (x) contexto.appendChild(x); });
    if (!contexto.childElementCount) contexto.appendChild(el('span', { classe: 'edap-dica' }, [icone('edit'), 'Clique em um texto para mudar']));
  }

  // ---------- Fotos ----------
  // Diminui para até 1920 px e regrava (tira a localização e outros dados da câmera). PNG pequeno (print) continua PNG
  function preparar(arquivo) {
    var falha = function () { throw new Error('"' + arquivo.name + '" não pôde ser aberta. Use uma foto JPG ou PNG.'); };
    return createImageBitmap(arquivo, { imageOrientation: 'from-image' }).then(function (img) {
      var e = Math.min(1, 1920 / Math.max(img.width, img.height));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * e));
      c.height = Math.max(1, Math.round(img.height * e));
      var g = c.getContext('2d');
      var gravar = function (tipo) { return new Promise(function (ok) { c.toBlob(ok, tipo, 0.88); }); };
      var jpg = function () { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return gravar('image/jpeg'); };
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, c.width, c.height);
      return arquivo.type === 'image/png' ? gravar('image/png').then(function (b) { return b && b.size < 1.5e6 ? b : jpg(); }) : jpg();
    }, falha).then(function (b) { return b || falha(); });
  }
  function enviarFotos(arquivos, alvo) {
    arquivos = Array.prototype.filter.call(arquivos, function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|hei[cf])$/i.test(f.name); });
    if (!arquivos.length) { avisar('Escolha arquivos de imagem.', 'erro'); return; }
    var ids = [];
    var erros = [];
    var dono = slides[atual].id;
    raiz.classList.add('enviando');
    palco.parentNode.classList.add('enviando');
    var fila = Promise.resolve();
    arquivos.forEach(function (f, i) {
      fila = fila.then(function () {
        status('upload', 'Enviando foto ' + (i + 1) + ' de ' + arquivos.length + '…');
        return preparar(f);
      }).then(function (blob) {
        var fd = new FormData();
        fd.append('imagens', blob, (f.name.replace(/\.[^.]*$/, '') || 'foto') + (blob.type === 'image/png' ? '.png' : '.jpg'));
        return pedir('/fotos', fd);
      }).then(function (j) { if (!j.ok) throw new Error(j.erro); ids.push(j.fotos[0].id); }).catch(function (e) { erros.push(e.name === 'TypeError' ? 'Sem conexão com o servidor.' : e.message); });
    });
    fila.then(function () {
      raiz.classList.remove('enviando');
      palco.parentNode.classList.remove('enviando');
      if (erros.length) avisar(erros[0] + (erros.length > 1 ? ' E mais ' + (erros.length - 1) + '.' : ''), 'erro');
      status(pendente || enviando ? 'sync' : 'cloud_done', pendente || enviando ? 'Salvando…' : 'Salvo');
      if (ids.length) distribuir(ids, dono, alvo);
    });
  }
  // As fotos entram no espaço escolhido, depois nos outros espaços de foto vazios do slide; o que sobrar vira slides novos
  function distribuir(ids, dono, alvo) {
    var i = slides.findIndex(function (s) { return s.id === dono; });
    if (i < 0) i = atual;
    var s = slides[i];
    mudar(function () {
      if (s.tipo === 'blocos') {
        var n = D.layouts.find(function (l) { return l.id === s.layout; }).caixas.length;
        var ordem = s.blocos.slice(0, n).map(function (_, k) { return k; });
        if (alvo !== null && alvo !== undefined && s.blocos[alvo]) { s.blocos[alvo].foto = ids.shift(); ordem = ordem.slice(alvo + 1).concat(ordem.slice(0, alvo)); }
        ordem.forEach(function (k) { var b = s.blocos[k]; if (ids.length && b.tipo === 'foto' && !b.foto) b.foto = ids.shift(); });
      }
      var novos = [];
      while (ids.length) {
        var q = ids.length >= 6 ? 6 : ids.length === 5 ? 3 : ids.length;
        novos.push({ id: novoId(), tipo: 'blocos', titulo: '', parte: s.parte || '', layout: { 1: 'um', 2: 'dois', 3: 'tres', 4: 'quatro', 6: 'seis' }[q], blocos: ids.splice(0, q).map(function (f) { return { tipo: 'foto', foto: f, modo: 'preencher', foco: 'centro', legenda: '' }; }) });
      }
      Array.prototype.splice.apply(slides, [i + 1, 0].concat(novos));
      if (novos.length) atual = i + 1;
    });
    var guardado = bloco;
    montarLista();
    escolher(atual);
    if (slides[atual].id === dono && guardado !== null) escolherBloco(guardado);
  }
  function escolherFotos(alvo) { fotoAlvo = alvo; $('edap-arquivo').value = ''; $('edap-arquivo').click(); }
  $('edap-arquivo').addEventListener('change', function () { if (this.files.length) enviarFotos(this.files, fotoAlvo); });
  $('edap-fotos').addEventListener('click', function () { escolherFotos(null); });
  // Fotos arrastadas do computador: no espaço em que forem soltas ou no slide
  var corpo = document.querySelector('.edap');
  var temArquivo = function (e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0; };
  corpo.addEventListener('dragover', function (e) { if (temArquivo(e)) { e.preventDefault(); corpo.classList.add('soltar'); } });
  corpo.addEventListener('dragleave', function (e) { if (!corpo.contains(e.relatedTarget)) corpo.classList.remove('soltar'); });
  corpo.addEventListener('drop', function (e) {
    corpo.classList.remove('soltar');
    if (!temArquivo(e)) return;
    e.preventDefault();
    var no = e.target.closest('#edap-slide [data-bloco]');
    var i = no ? Number(no.dataset.bloco) : null;
    enviarFotos(e.dataTransfer.files, i !== null && slides[atual].blocos[i].tipo === 'foto' ? i : null);
  });
  document.addEventListener('paste', function (e) {
    if (e.target.closest('input, textarea, [contenteditable]') || document.querySelector('dialog[open]')) return;
    var f = Array.prototype.filter.call((e.clipboardData && e.clipboardData.files) || [], function (x) { return /^image\//.test(x.type); });
    if (f.length) { e.preventDefault(); enviarFotos(f, bloco !== null && (slides[atual].blocos || [])[bloco] && slides[atual].blocos[bloco].tipo === 'foto' ? bloco : null); }
  });

  // ---------- Galeria de modelos ----------
  var galeria = $('dlg-galeria');
  var aba = 0;
  var medirGaleria = escalar($('edap-modelos'));
  $('edap-adicionar').addEventListener('click', function () {
    var area = $('edap-modelos');
    galeria.showModal();
    if (!area.childElementCount) area.appendChild(el('p', { classe: 'vazio', texto: 'Carregando os modelos…' }));
    salvar().then(function () { return fetch(URL_BASE + '/galeria', { credentials: 'same-origin' }); }).then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (j) {
      area.textContent = '';
      var abas = $('edap-abas');
      abas.textContent = '';
      j.grupos.forEach(function (g, k) {
        var grade = el('div', { classe: 'edap-grade' }, g.modelos.map(function (m) {
          return el('button', { type: 'button', disabled: !m.html, title: m.html ? null : 'Sem dados neste período', onclick: function () {
            var s = copia(m.item);
            s.id = novoId();
            s.parte = SEM_PARTE.indexOf(s.tipo) < 0 ? slides[atual].parte || '' : '';
            galeria.close();
            inserir([s], [{ h: '', paginas: [m.html], auto: '', n: 1 }]);
          } }, [mini(m.html), el('span', { texto: m.nome })]);
        }));
        var abrir = function () {
          aba = k;
          Array.prototype.forEach.call(area.children, function (x) { x.hidden = x !== grade; });
          Array.prototype.forEach.call(abas.children, function (x, i) { x.setAttribute('aria-pressed', String(i === k)); });
          medirGaleria();
        };
        area.appendChild(grade);
        abas.appendChild(el('button', { type: 'button', onclick: abrir }, [icone({ Fotos: 'photo_library', Textos: 'notes', Dados: 'bar_chart', 'Da empresa': 'domain' }[g.nome] || 'slideshow'), g.nome]));
        if (k === aba) abrir();
      });
      if (abas.children[aba]) abas.children[aba].click();
      medirGaleria();
    }).catch(function () { area.textContent = ''; area.appendChild(el('p', { classe: 'vazio', texto: 'Não foi possível carregar os modelos. Feche e tente de novo.' })); });
  });

  // ---------- Diálogos: dados e link ----------
  document.addEventListener('click', function (e) {
    var abrir = e.target.closest('[data-abrir]');
    if (abrir) $(abrir.dataset.abrir).showModal();
    var d = e.target.closest('dialog');
    if (d && (e.target === d || e.target.closest('[data-fechar]'))) d.close();
  });
  var formDados = $('form-dados');
  formDados.elements.periodo.addEventListener('change', function () { formDados.querySelector('[data-datas]').hidden = this.value !== 'datas'; });
  formDados.addEventListener('submit', function (e) {
    e.preventDefault();
    var botao = formDados.querySelector('.botao');
    var erro = formDados.querySelector('[data-erro]');
    var f = formDados.elements;
    erro.hidden = true;
    botao.classList.add('carregando-botao');
    botao.disabled = true;
    salvar().then(function (ok) {
      if (!ok) throw new Error('As últimas alterações ainda não foram salvas. Tente de novo em instantes.');
      return pedir('/dados', { periodo: f.periodo.value, de: f.de.value, ate: f.ate.value, base: f.base.value });
    }).then(function (j) { if (!j.ok) throw new Error(j.erro); location.reload(); }).catch(function (x) {
      botao.classList.remove('carregando-botao');
      botao.disabled = false;
      erro.lastElementChild.textContent = x.name === 'TypeError' ? 'Sem conexão com o servidor. Tente de novo.' : x.message;
      erro.hidden = false;
    });
  });
  function mudarLink(acao) {
    pedir('/link', { acao: acao }).then(function (j) {
      if (!j.ok) throw new Error(j.erro);
      $('edap-publico').checked = j.publico;
      $('edap-link').hidden = !j.publico;
      $('edap-url').value = j.link;
      $('edap-copiar').dataset.copiar = j.link;
      $('edap-abrir').href = j.link;
      avisar(acao === 'novo' ? 'Endereço trocado. O link antigo não abre mais.' : j.publico ? 'Link ligado.' : 'Link desligado.');
    }).catch(function (e) { $('edap-publico').checked = !$('edap-link').hidden; avisar(e.name === 'TypeError' ? 'Sem conexão com o servidor. Tente de novo.' : e.message, 'erro'); });
  }
  $('edap-publico').addEventListener('change', function () { mudarLink(this.checked ? 'ligar' : 'desligar'); });
  $('edap-novo-link').addEventListener('click', function () { if (window.confirm('Trocar o endereço? O link que você já enviou para de funcionar.')) mudarLink('novo'); });
  $('edap-url').addEventListener('focus', function () { this.select(); });

  // Apresentar e baixar esperam o que falta salvar
  $('edap-apresentar').addEventListener('click', function (e) {
    var d = desenhos[slides[atual].id];
    var n = Number(lista.children[atual].querySelector('.edap-n').textContent);
    var url = URL_BASE + '/apresentar' + (n && !(d && d.fora) ? '#' + (n + pagina) : '');
    this.href = url;
    if (!pendente && !enviando) return;
    e.preventDefault();
    var aba = window.open('about:blank', '_blank');
    salvar().then(function () { if (aba) aba.location.href = url; });
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[data-antes]');
    if (!a || (!pendente && !enviando)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    salvar().then(function (ok) { if (ok) a.click(); });
  }, true);
  document.addEventListener('keydown', function (e) {
    if (document.querySelector('dialog[open]') || (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]'))) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); desfazer(); }
  });

  // Recolher a lista de slides (a escolha fica guardada no navegador)
  var corpoEditor = $('edap-corpo');
  function recolherTiras(sim, guardar) {
    corpoEditor.classList.toggle('sem-tiras', sim);
    var b = $('edap-recolher');
    b.title = sim ? 'Mostrar os slides' : 'Recolher os slides';
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-expanded', String(!sim));
    b.firstElementChild.textContent = sim ? 'left_panel_open' : 'left_panel_close';
    if (guardar) { try { localStorage.setItem('edap-sem-tiras', sim ? '1' : '0'); } catch (e) { /* sem armazenamento */ } }
  }
  $('edap-recolher').addEventListener('click', function () { recolherTiras(!corpoEditor.classList.contains('sem-tiras'), true); });
  var semTiras = false;
  try { semTiras = localStorage.getItem('edap-sem-tiras') === '1'; } catch (e) { /* sem armazenamento */ }
  recolherTiras(semTiras);

  tudo();
})();
