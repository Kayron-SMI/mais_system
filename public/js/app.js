// Comportamentos gerais: menu lateral, contador de notificações, confirmações e animação de carregamento.
(function () {
  var raiz = document.documentElement;

  // ---------- Notificações: contador atualizado sozinho ----------
  var badge = document.getElementById('notif-badge');
  var tituloBase = document.title.replace(/^\(\d+\+?\)\s*/, '');
  function atualizar(n) {
    if (!badge) return;
    badge.hidden = !n;
    badge.textContent = n > 99 ? '99+' : String(n);
    document.title = (n ? '(' + n + ') ' : '') + tituloBase;
    document.querySelectorAll('[data-notif-qtd]').forEach(function (c) { c.hidden = !n; c.textContent = badge.textContent; });
  }
  if (badge) {
    // Consulta a cada 60 s (só com a aba visível)
    setInterval(function () {
      if (document.hidden) return;
      fetch('/notificacoes/contagem', { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { if (d) atualizar(d.naoLidas); })
        .catch(function () {});
    }, 60000);
  }

  // Fecha o menu do sino ao clicar fora ou apertar Esc
  var notif = document.querySelector('details.notif');
  if (notif) {
    document.addEventListener('click', function (e) { if (notif.open && !notif.contains(e.target)) notif.open = false; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') notif.open = false; });
  }

  // ---------- Menu lateral ----------
  var lateral = document.getElementById('lateral');
  var abrirMenu = document.getElementById('abrir-menu');
  var fundo = document.getElementById('fundo-menu');
  var recolher = document.getElementById('recolher-menu');

  function menuCelular(aberto) {
    if (!lateral) return;
    raiz.classList.toggle('menu-aberto', aberto);
    if (abrirMenu) abrirMenu.setAttribute('aria-expanded', String(aberto));
    if (fundo) fundo.hidden = !aberto;
    if (aberto) { var primeiro = lateral.querySelector('a'); if (primeiro) primeiro.focus(); }
  }
  if (abrirMenu) abrirMenu.addEventListener('click', function () { menuCelular(!raiz.classList.contains('menu-aberto')); });
  if (fundo) fundo.addEventListener('click', function () { menuCelular(false); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && raiz.classList.contains('menu-aberto')) { menuCelular(false); if (abrirMenu) abrirMenu.focus(); }
  });

  function rotuloRecolher() {
    if (!recolher) return;
    var r = raiz.classList.contains('menu-recolhido');
    recolher.setAttribute('aria-label', r ? 'Expandir menu' : 'Recolher menu');
    recolher.title = r ? 'Expandir menu' : 'Recolher menu';
    recolher.querySelector('span').textContent = r ? 'left_panel_open' : 'left_panel_close';
  }
  if (recolher) {
    rotuloRecolher();
    recolher.addEventListener('click', function () {
      raiz.classList.toggle('menu-recolhido');
      try { localStorage.setItem('menu-recolhido', raiz.classList.contains('menu-recolhido') ? '1' : '0'); } catch (e) { /* sem armazenamento */ }
      rotuloRecolher();
    });
  }

  // ---------- Tema (claro / escuro / automático) ----------
  // Aplica na hora (data-tema no <html>) e salva no cadastro da pessoa; sem JavaScript, o formulário envia normalmente.
  var formTema = document.querySelector('[data-tema-form]');
  if (formTema) {
    formTema.addEventListener('submit', function (e) {
      var b = e.submitter;
      if (!b || !window.fetch) return;
      e.preventDefault();
      var tema = b.value;
      document.documentElement.dataset.tema = tema;
      formTema.querySelectorAll('button[name=tema]').forEach(function (x) { x.setAttribute('aria-checked', String(x === b)); });
      var icone = document.querySelector('[data-tema-icone]');
      if (icone) icone.textContent = b.dataset.icone;
      var menu = formTema.closest('details');
      if (menu) menu.open = false;
      var dados = new URLSearchParams({ tema: tema, _csrf: formTema.elements._csrf.value });
      fetch(formTema.action, { method: 'POST', body: dados, headers: { Accept: 'application/json' }, credentials: 'same-origin' }).catch(function () { /* fica só nesta página */ });
    });
    document.addEventListener('click', function (e) {
      var menu = formTema.closest('details');
      if (menu && menu.open && !menu.contains(e.target)) menu.open = false;
    });
  }

  // ---------- Área recolhível (ex.: descrição da demanda) ----------
  // Começa recolhida (3 linhas); o botão só aparece se o conteúdo não couber.
  document.querySelectorAll('[data-alternar-recolher]').forEach(function (b) {
    var area = document.getElementById(b.dataset.alternarRecolher);
    if (!area) return;
    var rotulo = b.querySelector('[data-rotulo]');
    function medir() {
      if (!area.classList.contains('recolhido')) return;
      area.classList.remove('cabe');
      var cabe = area.scrollHeight <= area.clientHeight + 2;
      area.classList.toggle('cabe', cabe);
      b.hidden = cabe;
    }
    b.addEventListener('click', function () {
      var abrir = area.classList.contains('recolhido');
      area.classList.toggle('recolhido', !abrir);
      b.setAttribute('aria-expanded', String(abrir));
      if (rotulo) rotulo.textContent = abrir ? 'Mostrar menos' : 'Mostrar tudo';
      var icone = b.querySelector('.material-symbols-outlined');
      if (icone) icone.textContent = abrir ? 'expand_less' : 'expand_more';
    });
    medir();
    window.addEventListener('load', medir); // imagens da descrição mudam a altura
    window.addEventListener('resize', medir);
  });

  // ---------- Confirmação (data-confirmar) ----------
  // Formulários com data-confirmar pedem confirmação antes de enviar (texto já escapado no HTML)
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (form && form.dataset && form.dataset.confirmar && !window.confirm(form.dataset.confirmar)) e.preventDefault();
  }, true);

  // ---------- Envio ao mudar (ex.: agrupamento do dashboard) ----------
  // Sem datas escolhidas pela pessoa, trocar o agrupamento volta ao período padrão dele
  document.addEventListener('change', function (e) {
    var campo = e.target;
    if (!campo || !campo.hasAttribute || !campo.hasAttribute('data-enviar-ao-mudar') || !campo.form) return;
    var form = campo.form;
    if (form.dataset.personalizado !== '1') {
      ['de', 'ate'].forEach(function (n) { if (form.elements[n]) form.elements[n].disabled = true; });
    }
    if (form.requestSubmit) form.requestSubmit(); else form.submit();
  });

  // ---------- Animação de carregamento ----------
  var barra = document.getElementById('carregando');
  var timerBarra = null;
  function mostrarCarregando(atraso) {
    if (!barra) return;
    clearTimeout(timerBarra);
    timerBarra = setTimeout(function () { barra.hidden = false; }, atraso || 0);
  }
  function limparCarregando() {
    clearTimeout(timerBarra);
    if (barra) barra.hidden = true;
    document.querySelectorAll('form[data-enviando]').forEach(function (f) { delete f.dataset.enviando; f.removeAttribute('aria-busy'); });
    document.querySelectorAll('form[data-personalizado] input[disabled]').forEach(function (i) { i.disabled = false; });
    document.querySelectorAll('.carregando-botao').forEach(function (b) { b.classList.remove('carregando-botao'); b.removeAttribute('aria-busy'); });
  }

  // Envio de formulário: barra no topo + botão com indicador; impede o clique duplo
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (e.defaultPrevented || !form || form.target === '_blank') return;
    if (form.dataset.enviando) { e.preventDefault(); return; }
    form.dataset.enviando = '1';
    form.setAttribute('aria-busy', 'true');
    var botao = e.submitter || form.querySelector('button:not([type=button]), input[type=submit]');
    if (botao) { botao.classList.add('carregando-botao'); botao.setAttribute('aria-busy', 'true'); }
    mostrarCarregando(0);
  });

  // Navegação por link interno: barra no topo se demorar mais de 150 ms
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target && a.target !== '_self') return;
    if (a.hasAttribute('download') || a.origin !== location.origin) return;
    if (a.pathname === location.pathname && a.search === location.search && a.hash) return; // âncora na mesma página
    if (a.pathname.indexOf('/anexos/') === 0) return;
    mostrarCarregando(150);
  });

  // Voltar pelo navegador (página restaurada do cache) não pode ficar "carregando"
  window.addEventListener('pageshow', limparCarregando);
})();
