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
  // Notificações novas chegam sem recarregar a página: a cada 15 s (e ao voltar para a aba) consulta o servidor;
  // o que chegou depois da última conhecida vira um aviso no canto (com "Abrir") e o menu do sino é atualizado.
  // Nada na página é recarregado: o que está sendo digitado fica como está.
  var ultimaNotif = badge ? Number(badge.getAttribute('data-ultima') || 0) : 0;
  var qtdNotif = badge ? Number(badge.getAttribute('data-qtd') || 0) : 0;
  var menuDesatualizado = false;
  function trocarMenuNotif() {
    var det = document.querySelector('details.notif');
    var menu = det && det.querySelector('.notif-menu');
    if (!menu) return;
    if (det.open) { menuDesatualizado = true; return; } // aberto: troca quando fechar
    menuDesatualizado = false;
    fetch('/notificacoes/menu?voltar=' + encodeURIComponent(location.pathname + location.search), { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.text() : null; })
      .then(function (html) {
        if (!html) return;
        var novo = new DOMParser().parseFromString(html, 'text/html').querySelector('.notif-menu');
        if (novo && !det.open) menu.replaceWith(document.importNode(novo, true));
        else if (novo) menuDesatualizado = true;
      })
      .catch(function () {});
  }
  // Uma consulta por vez: ao voltar para a aba, o "visibilitychange" e o relógio de 15 s disparavam duas consultas
  // juntas, com o mesmo "desde", e cada uma mostrava o mesmo lote de avisos (cartões duplicados). Além disso, cada
  // notificação só vira aviso uma vez (ids já mostrados), mesmo que chegue em duas respostas.
  var consultandoNotif = false;
  var notifMostradas = {};
  function consultarNotif() {
    if (!badge || document.hidden || consultandoNotif) return;
    consultandoNotif = true;
    fetch('/notificacoes/contagem?desde=' + ultimaNotif, { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d) return;
        var mudou = d.naoLidas !== qtdNotif;
        qtdNotif = d.naoLidas;
        atualizar(d.naoLidas);
        (d.novas || []).slice().reverse().forEach(function (n) {
          if (n.id <= ultimaNotif || notifMostradas[n.id]) return;
          notifMostradas[n.id] = true;
          if (window.mostrarAviso) window.mostrarAviso(n.titulo, 'notif', { notificacaoId: n.id, detalhe: n.texto });
        });
        (d.novas || []).forEach(function (n) { ultimaNotif = Math.max(ultimaNotif, n.id); });
        if (d.ultima) ultimaNotif = Math.max(ultimaNotif, d.ultima);
        if (mudou || (d.novas && d.novas.length)) trocarMenuNotif();
      })
      .catch(function () {})
      .then(function () { consultandoNotif = false; });
  }
  if (badge) {
    setInterval(consultarNotif, 15000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) consultarNotif(); });
    var detNotif = document.querySelector('details.notif');
    if (detNotif) detNotif.addEventListener('toggle', function () { if (!detNotif.open && menuDesatualizado) trocarMenuNotif(); });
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

  // ---------- Filtros aplicados na hora (form[data-filtro-auto]) ----------
  // Não há botão "Filtrar": escolher numa lista, marcar ou mudar uma data já aplica; texto aplica ao parar de digitar
  // (Enter aplica na hora). Com data-filtro-swap, a página nova vem por fetch e só as partes [data-filtro-parte]
  // (pelo id) são trocadas: a página não recarrega e o campo em uso não é mexido. Sem ele, navega para o endereço
  // (e, ao voltar, reabre o modal de filtros e devolve o foco ao campo).
  var formFiltro = document.querySelector('form[data-filtro-auto]');
  var seqFiltro = 0;
  var ctrlFiltro = null;
  var timerFiltro = null;
  function urlDoFiltro(form, gatilho) {
    var p = new URLSearchParams();
    new FormData(form).forEach(function (v, k) { if (typeof v === 'string' && v !== '') p.append(k, v); });
    // Dashboard: trocar o agrupamento sem datas escolhidas volta ao período padrão dele
    if (gatilho && gatilho.hasAttribute && gatilho.hasAttribute('data-enviar-ao-mudar') && form.dataset.personalizado === '0') { p.delete('de'); p.delete('ate'); }
    var q = p.toString();
    return (form.getAttribute('action') || location.pathname).split('?')[0] + (q ? '?' + q : '');
  }
  function aplicarFiltro(form, gatilho) {
    clearTimeout(timerFiltro);
    // Listas paginadas: mudar qualquer filtro (ou os itens por página) volta à página 1; trocar de página e o
    // botão Atualizar mantêm a página
    var mantemPagina = gatilho && gatilho.hasAttribute && (gatilho.hasAttribute('data-ir-pagina') || gatilho.hasAttribute('data-filtro-recarregar'));
    if (form.elements.pagina && !mantemPagina) form.elements.pagina.value = '';
    var url = urlDoFiltro(form, gatilho);
    if (!form.hasAttribute('data-filtro-swap')) {
      var ativo = document.activeElement;
      var dlg = ativo && ativo.closest ? ativo.closest('dialog[open]') : null;
      try { sessionStorage.setItem('filtro-foco', JSON.stringify({ caminho: location.pathname, nome: ativo && ativo.name || '', dialogo: dlg ? dlg.id : '' })); } catch (e) { /* sem armazenamento */ }
      mostrarCarregando(0);
      location.assign(url);
      return;
    }
    var meu = ++seqFiltro;
    if (ctrlFiltro) ctrlFiltro.abort();
    ctrlFiltro = window.AbortController ? new AbortController() : null;
    mostrarCarregando(120);
    document.querySelectorAll('[data-filtro-parte]').forEach(function (p) { p.classList.add('atualizando'); });
    fetch(url, { credentials: 'same-origin', signal: ctrlFiltro ? ctrlFiltro.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(function (html) {
        if (meu !== seqFiltro) return;
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var ativo = document.activeElement;
        var refocar = null;
        document.querySelectorAll('[data-filtro-parte]').forEach(function (atual) {
          var novo = atual.id ? doc.getElementById(atual.id) : null;
          atual.classList.remove('atualizando');
          if (!novo) return;
          // O campo do filtro que a pessoa está usando fica como está. Exceção: o "Mostrar N por página" fica dentro
          // da própria lista, então a lista é trocada assim mesmo e o foco volta ao seletor novo
          if (ativo && ativo.form === form && atual.contains(ativo)) {
            if (!ativo.hasAttribute('data-por-pagina')) return;
            refocar = atual.id;
          }
          atual.replaceWith(document.importNode(novo, true));
        });
        if (refocar) {
          var selNovo = document.querySelector('#' + refocar + ' [data-por-pagina]');
          if (selNovo) selNovo.focus({ preventScroll: true });
        }
        var novoForm = form.id ? doc.getElementById(form.id) : null;
        if (novoForm && novoForm.hasAttribute('data-personalizado')) form.dataset.personalizado = novoForm.dataset.personalizado;
        tituloBase = doc.title.replace(/^\(\d+\+?\)\s*/, '');
        document.title = (badge && !badge.hidden ? '(' + badge.textContent + ') ' : '') + tituloBase;
        history.replaceState(null, '', url);
        limparCarregando();
        document.dispatchEvent(new CustomEvent('filtro:atualizado'));
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') return;
        location.assign(url); // sem conexão ou erro: carrega a página inteira
      });
  }
  window.aplicarFiltro = function () { if (formFiltro) aplicarFiltro(formFiltro); };
  if (formFiltro) {
    var agendarFiltro = function (gatilho, ms) { clearTimeout(timerFiltro); timerFiltro = setTimeout(function () { aplicarFiltro(formFiltro, gatilho); }, ms); };
    var ehTexto = function (c) { return c.tagName === 'TEXTAREA' || (c.tagName === 'INPUT' && /^(search|text|email|number)$/.test(c.type)); };
    formFiltro.addEventListener('input', function (e) {
      var c = e.target;
      if (ehTexto(c)) agendarFiltro(c, 450);
      else if (c.type === 'date') agendarFiltro(c, 700); // data digitada: espera terminar
    });
    formFiltro.addEventListener('change', function (e) {
      var c = e.target;
      if (ehTexto(c)) return; // já aplicado pelo "input"
      if (c.type === 'date') agendarFiltro(c, 700); else aplicarFiltro(formFiltro, c);
    });
    formFiltro.addEventListener('submit', function (e) { e.preventDefault(); aplicarFiltro(formFiltro); }, true);
    // Etiqueta de filtro ativo (X) e "Limpar filtros": data-tirar-filtro='{"campo":"valor padrão"}'
    document.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-tirar-filtro]') : null;
      if (!b) return;
      e.preventDefault();
      var valores = {};
      try { valores = JSON.parse(b.getAttribute('data-tirar-filtro')); } catch (err) { return; }
      Object.keys(valores).forEach(function (k) {
        var c = formFiltro.elements[k];
        if (c) c.value = valores[k];
      });
      aplicarFiltro(formFiltro);
    });
    // Botão "Atualizar" da lista
    document.addEventListener('click', function (e) {
      var rec = e.target.closest ? e.target.closest('[data-filtro-recarregar]') : null;
      if (rec) aplicarFiltro(formFiltro, rec);
    });
    // Paginação das listas (partials/paginacao-lista): botões de página e "Mostrar N por página"
    document.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-ir-pagina]') : null;
      if (!b || b.disabled || !formFiltro.elements.pagina) return;
      formFiltro.elements.pagina.value = b.getAttribute('data-ir-pagina');
      var lista = b.closest('[data-filtro-parte]');
      // Depois de trocar, leva para o começo da lista (sem animação)
      document.addEventListener('filtro:atualizado', function topo() {
        var nova = lista && lista.id ? document.getElementById(lista.id) : null;
        if (nova && nova.getBoundingClientRect().top < 0) nova.scrollIntoView({ block: 'start' });
      }, { once: true });
      aplicarFiltro(formFiltro, b);
    });
    document.addEventListener('change', function (e) {
      var sel = e.target;
      if (sel && sel.hasAttribute && sel.hasAttribute('data-por-pagina') && sel.form === formFiltro) aplicarFiltro(formFiltro, sel);
    });
    // Voltou de uma navegação do filtro: reabre o modal e devolve o foco ao campo
    try {
      var foco = JSON.parse(sessionStorage.getItem('filtro-foco') || 'null');
      sessionStorage.removeItem('filtro-foco');
      if (foco && foco.caminho === location.pathname) {
        var d = foco.dialogo && document.getElementById(foco.dialogo);
        if (d && typeof d.showModal === 'function') d.showModal();
        var campo = foco.nome && formFiltro.elements[foco.nome];
        if (campo && campo.focus && !campo.length) campo.focus();
      }
    } catch (e) { /* sem armazenamento */ }
  }

  // ---------- Modais de filtros (dialog.dialogo-filtros: Filtros da lista, Período) ----------
  // [data-abrir-filtros="id"] abre; X, Esc e clique fora fecham (o que foi escolhido já está aplicado).
  // Atalhos preenchem De/Até; "Limpar período" esvazia as datas. Os dois aplicam na hora.
  var isoData = function (d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  document.querySelectorAll('[data-abrir-filtros]').forEach(function (b) {
    var dlg = document.getElementById(b.getAttribute('data-abrir-filtros'));
    if (!dlg) return;
    b.addEventListener('click', function () {
      if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
      var primeiro = dlg.querySelector('select, input');
      if (primeiro) primeiro.focus();
    });
  });
  document.querySelectorAll('dialog.dialogo-filtros').forEach(function (dlg) {
    var form = dlg.closest('form');
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg || e.target.closest('[data-fechar-filtros]')) dlg.close();
      if (e.target.closest('[data-limpar-periodo]')) {
        dlg.querySelectorAll('input[type=date]').forEach(function (c) { c.value = ''; });
        if (form) aplicarFiltro(form);
      }
    });
    dlg.addEventListener('change', function (e) {
      var s = e.target.closest('[data-atalho-periodo]');
      if (!s || !s.value) return;
      var c = s.dataset.atalhoPeriodo;
      var de = dlg.querySelector('[name="' + c + '_de"]');
      var ate = dlg.querySelector('[name="' + c + '_ate"]');
      var h = new Date(); var ini = new Date(h); var fim = new Date(h);
      if (s.value === '7' || s.value === '30') ini.setDate(h.getDate() - Number(s.value) + 1);
      else if (s.value === 'mes') ini = new Date(h.getFullYear(), h.getMonth(), 1);
      else if (s.value === 'mes-passado') { ini = new Date(h.getFullYear(), h.getMonth() - 1, 1); fim = new Date(h.getFullYear(), h.getMonth(), 0); }
      else if (s.value === 'ano') ini = new Date(h.getFullYear(), 0, 1);
      if (s.value === 'limpar') { de.value = ''; ate.value = ''; } else { de.value = isoData(ini); ate.value = isoData(fim); }
      s.value = '';
      if (form) aplicarFiltro(form);
    });
  });

  // ---------- Confirmação (data-confirmar) ----------
  // Formulários com data-confirmar pedem confirmação antes de enviar (texto já escapado no HTML)
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (form && form.dataset && form.dataset.confirmar && !window.confirm(form.dataset.confirmar)) e.preventDefault();
  }, true);

  // ---------- Envio ao mudar (formulários sem data-filtro-auto) ----------
  document.addEventListener('change', function (e) {
    var campo = e.target;
    if (!campo || !campo.hasAttribute || !campo.hasAttribute('data-enviar-ao-mudar') || !campo.form) return;
    if (campo.form.hasAttribute('data-filtro-auto')) return; // já aplicado acima
    if (campo.form.requestSubmit) campo.form.requestSubmit(); else campo.form.submit();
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
  var ICONES_TOAST = { ok: 'check_circle', erro: 'error', alerta: 'warning', notif: 'notifications_active' };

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
    else if (t.classList.contains('notif')) t._tempo = setTimeout(function () { fecharToast(t, 1); }, 10000);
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

  // tipo 'notif' (notificação nova): opcoes.detalhe (texto menor) e opcoes.notificacaoId (botão "Abrir", que marca como lida)
  window.mostrarAviso = function (msg, tipo, opcoes) {
    opcoes = opcoes || {};
    if (!caixaToasts) { window.alert(msg); return; }
    tipo = ICONES_TOAST[tipo] ? tipo : 'ok';
    var t = document.createElement('div');
    t.className = 'toast ' + tipo;
    t.setAttribute('role', tipo === 'ok' || tipo === 'notif' ? 'status' : 'alert');
    var icone = document.createElement('span');
    icone.className = 'material-symbols-outlined toast-icone';
    icone.setAttribute('aria-hidden', 'true');
    icone.textContent = ICONES_TOAST[tipo];
    var texto = document.createElement('span');
    texto.className = 'toast-texto';
    texto.textContent = msg;
    if (opcoes.detalhe) {
      var det = document.createElement('small');
      det.textContent = opcoes.detalhe;
      texto.appendChild(det);
    }
    var csrf = document.querySelector('input[name=_csrf]');
    if (opcoes.notificacaoId && csrf) {
      var f = document.createElement('form');
      f.method = 'post';
      f.action = '/notificacoes/' + Number(opcoes.notificacaoId) + '/ir';
      f.className = 'toast-acao';
      var h = document.createElement('input');
      h.type = 'hidden'; h.name = '_csrf'; h.value = csrf.value;
      var b = document.createElement('button');
      b.className = 'botao-texto';
      b.textContent = 'Abrir';
      f.appendChild(h); f.appendChild(b);
      texto.appendChild(f);
    }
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
