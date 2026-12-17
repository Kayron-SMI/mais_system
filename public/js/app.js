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

  // ---------- Filtro por período (lista da equipe e Kanban) ----------
  // Botão "Período" abre o modal; atalhos preenchem De/Até; "Limpar período" esvazia e aplica; X/Esc/fundo fecham sem aplicar
  var dlgPeriodo = document.getElementById('dlg-periodo');
  if (dlgPeriodo) {
    var formPeriodo = dlgPeriodo.closest('form');
    var guardados = null;
    var campos = function () { return dlgPeriodo.querySelectorAll('input[type=date]'); };
    var iso = function (d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    var restaurar = function () { if (guardados) campos().forEach(function (c, i) { c.value = guardados[i]; }); dlgPeriodo.querySelectorAll('[data-atalho-periodo]').forEach(function (s) { s.value = ''; }); };
    document.querySelectorAll('[data-abrir-periodo]').forEach(function (b) {
      b.addEventListener('click', function () {
        guardados = Array.prototype.map.call(campos(), function (c) { return c.value; });
        if (typeof dlgPeriodo.showModal === 'function') dlgPeriodo.showModal(); else dlgPeriodo.setAttribute('open', '');
        var primeiro = campos()[0];
        if (primeiro) primeiro.focus();
      });
    });
    var fechar = function () { restaurar(); dlgPeriodo.close(); };
    dlgPeriodo.addEventListener('click', function (e) {
      if (e.target === dlgPeriodo || e.target.closest('[data-fechar-periodo]')) fechar();
      if (e.target.closest('[data-limpar-periodo]')) {
        campos().forEach(function (c) { c.value = ''; });
        guardados = null;
        if (formPeriodo.requestSubmit) formPeriodo.requestSubmit(); else formPeriodo.submit();
      }
    });
    dlgPeriodo.addEventListener('cancel', function () { restaurar(); });
    dlgPeriodo.addEventListener('change', function (e) {
      var s = e.target.closest('[data-atalho-periodo]');
      if (!s || !s.value) return;
      var c = s.dataset.atalhoPeriodo;
      var de = dlgPeriodo.querySelector('[name="' + c + '_de"]');
      var ate = dlgPeriodo.querySelector('[name="' + c + '_ate"]');
      var h = new Date(); var ini = new Date(h); var fim = new Date(h);
      if (s.value === '7' || s.value === '30') ini.setDate(h.getDate() - Number(s.value) + 1);
      else if (s.value === 'mes') ini = new Date(h.getFullYear(), h.getMonth(), 1);
      else if (s.value === 'mes-passado') { ini = new Date(h.getFullYear(), h.getMonth() - 1, 1); fim = new Date(h.getFullYear(), h.getMonth(), 0); }
      else if (s.value === 'ano') ini = new Date(h.getFullYear(), 0, 1);
      if (s.value === 'limpar') { de.value = ''; ate.value = ''; } else { de.value = iso(ini); ate.value = iso(fim); }
      s.value = '';
    });
    // Ao aplicar, campos vazios do período não vão para o endereço
    formPeriodo.addEventListener('formdata', function (e) {
      ['abertura', 'conclusao', 'prazo'].forEach(function (c) { ['_de', '_ate'].forEach(function (s) { if (!e.formData.get(c + s)) e.formData.delete(c + s); }); });
    });
  }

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

  // Envio por fetch (form[data-envio-fetch]): em erro, mostra a mensagem acima do formulário e mantém o que foi
  // digitado; em sucesso, vai para o destino (a mensagem de sucesso vem do servidor).
  function avisoDoForm(form, msg) {
    var ant = form.previousElementSibling;
    var aviso = ant && ant.hasAttribute('data-aviso-form') ? ant : null;
    if (!msg) { if (aviso) aviso.remove(); return; }
    if (!aviso) {
      aviso = document.createElement('div');
      aviso.className = 'aviso erro';
      aviso.setAttribute('data-aviso-form', '');
      aviso.setAttribute('role', 'alert');
      var icone = document.createElement('span');
      icone.className = 'material-symbols-outlined';
      icone.setAttribute('aria-hidden', 'true');
      icone.textContent = 'error';
      aviso.appendChild(icone);
      aviso.appendChild(document.createElement('span'));
      form.parentNode.insertBefore(aviso, form);
    }
    aviso.lastChild.textContent = msg;
    aviso.scrollIntoView({ block: 'nearest' });
  }
  function enviarPorFetch(form) {
    avisoDoForm(form, null);
    var corpo = new URLSearchParams(new FormData(form));
    var falhou = function (msg) { limparCarregando(); avisoDoForm(form, msg); };
    fetch(form.action, { method: 'POST', credentials: 'same-origin', headers: { 'x-resposta': 'json' }, body: corpo })
      .then(function (r) { return r.json().catch(function () { return { ok: false, erro: 'Não foi possível salvar. Recarregue a página e tente de novo.' }; }); })
      .then(function (j) {
        if (j && j.ok) { location.href = j.destino || location.href; return; }
        falhou((j && j.erro) || 'Não foi possível salvar.');
      })
      .catch(function () { falhou('Sem conexão com o servidor. Tente de novo.'); });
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
    if (form.hasAttribute('data-envio-fetch')) { e.preventDefault(); enviarPorFetch(form); }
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

  // ---------- Avisos no canto inferior direito (toasts) ----------
  // Arrastar para o lado (mouse ou dedo) ou clicar no X remove sem recarregar a página.
  // O de sucesso some sozinho em 6 s (pausa com o mouse em cima ou com o foco nele); erro e alerta ficam até fechar.
  // Outros scripts mostram avisos com window.mostrarAviso('texto', 'ok' | 'erro' | 'alerta').
  var caixaToasts = document.getElementById('toasts');
  var ICONES_TOAST = { ok: 'check_circle', erro: 'error', alerta: 'warning' };

  function fecharToast(t, direcao) {
    if (t.dataset.saindo) return;
    t.dataset.saindo = '1';
    clearTimeout(t._tempo);
    t.classList.remove('arrastando');
    t.classList.add('saindo');
    t.style.transform = 'translateX(' + (direcao || 1) * (t.offsetWidth + 32) + 'px)';
    var remover = function () { if (t.parentNode) t.parentNode.removeChild(t); };
    t.addEventListener('transitionend', remover);
    setTimeout(remover, 400); // sem animação (reduzir movimento), transitionend não dispara
  }

  function agendarToast(t) {
    clearTimeout(t._tempo);
    if (t.classList.contains('ok')) t._tempo = setTimeout(function () { fecharToast(t, 1); }, 6000);
  }

  function prepararToast(t) {
    var fechar = t.querySelector('.toast-fechar');
    if (fechar) fechar.addEventListener('click', function () { fecharToast(t, 1); });
    t.addEventListener('mouseenter', function () { clearTimeout(t._tempo); });
    t.addEventListener('mouseleave', function () { agendarToast(t); });
    t.addEventListener('focusin', function () { clearTimeout(t._tempo); });
    t.addEventListener('focusout', function () { agendarToast(t); });

    var inicioX = null, inicioT = 0, dx = 0;
    t.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || (e.target.closest && e.target.closest('button, a'))) return;
      inicioX = e.clientX; inicioT = Date.now(); dx = 0;
      t.setPointerCapture(e.pointerId);
      t.classList.add('arrastando');
      clearTimeout(t._tempo);
    });
    t.addEventListener('pointermove', function (e) {
      if (inicioX === null) return;
      dx = e.clientX - inicioX;
      t.style.transform = 'translateX(' + dx + 'px)';
      t.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / t.offsetWidth));
    });
    var soltar = function () {
      if (inicioX === null) return;
      inicioX = null;
      var rapido = Math.abs(dx) > 30 && Math.abs(dx) / Math.max(1, Date.now() - inicioT) > 0.5;
      if (Math.abs(dx) > t.offsetWidth * 0.3 || rapido) { t.style.opacity = ''; fecharToast(t, dx < 0 ? -1 : 1); return; }
      t.classList.remove('arrastando');
      t.style.transform = '';
      t.style.opacity = '';
      agendarToast(t);
    };
    t.addEventListener('pointerup', soltar);
    t.addEventListener('pointercancel', soltar);
    agendarToast(t);
  }

  window.mostrarAviso = function (msg, tipo) {
    if (!caixaToasts) { window.alert(msg); return; }
    tipo = ICONES_TOAST[tipo] ? tipo : 'ok';
    var t = document.createElement('div');
    t.className = 'toast ' + tipo;
    t.setAttribute('role', tipo === 'ok' ? 'status' : 'alert');
    var icone = document.createElement('span');
    icone.className = 'material-symbols-outlined toast-icone';
    icone.setAttribute('aria-hidden', 'true');
    icone.textContent = ICONES_TOAST[tipo];
    var texto = document.createElement('span');
    texto.className = 'toast-texto';
    texto.textContent = msg;
    var fechar = document.createElement('button');
    fechar.type = 'button';
    fechar.className = 'icone-botao escuro toast-fechar';
    fechar.setAttribute('aria-label', 'Fechar o aviso');
    fechar.title = 'Fechar';
    fechar.innerHTML = '<span class="material-symbols-outlined">close</span>';
    t.appendChild(icone); t.appendChild(texto); t.appendChild(fechar);
    // No máximo 4 na tela: o mais antigo sai
    var abertos = caixaToasts.querySelectorAll('.toast:not(.saindo)');
    if (abertos.length >= 4) fecharToast(abertos[0], 1);
    caixaToasts.appendChild(t);
    prepararToast(t);
    return t;
  };

  if (caixaToasts) caixaToasts.querySelectorAll('.toast').forEach(prepararToast);
})();
