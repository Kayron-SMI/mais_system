// Administração > Usuários e Perfis de acesso: modais de edição, áreas (abas) do modal, resumo do perfil,
// marcar todas as funções de uma área, funções que dependem de outra e busca na tabela.
(function () {
  // ---------- Modais: [data-abrir-dialogo="id"] abre; [data-fechar-dialogo] ou clique no fundo fecha ----------
  function abrir(dlg) {
    var primeira = dlg.querySelector('[role=tab]');
    if (primeira) mostrarArea(dlg, primeira.dataset.aba, false);
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    var campo = dlg.querySelector('[role=tabpanel]:not([hidden]) input:not([type=hidden]):not([disabled]), [role=tabpanel]:not([hidden]) select, form input:not([type=hidden]):not([disabled])');
    if (campo) campo.focus();
  }
  function fechar(dlg) {
    // Cancelar descarta o que foi digitado e o aviso de erro
    dlg.querySelectorAll('form').forEach(function (f) { f.reset(); });
    dlg.querySelectorAll('[data-aviso-form]').forEach(function (a) { a.remove(); });
    atualizarPerfil(dlg);
    dlg.querySelectorAll('[data-grupo-funcoes]').forEach(atualizarGrupo);
    dlg.close();
  }
  document.querySelectorAll('[data-abrir-dialogo]').forEach(function (b) {
    var dlg = document.getElementById(b.dataset.abrirDialogo);
    if (dlg) b.addEventListener('click', function () { abrir(dlg); });
  });
  document.querySelectorAll('dialog[id^="dlg-usuario-"], dialog[id^="dlg-perfil-"]').forEach(function (dlg) {
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg || e.target.closest('[data-fechar-dialogo]')) fechar(dlg);
    });
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); fechar(dlg); }); // tecla Esc
  });

  // ---------- Áreas do modal (Dados, Acesso, Senha, Remover) ----------
  function mostrarArea(dlg, chave, focar) {
    dlg.querySelectorAll('[role=tab]').forEach(function (t) {
      var ativa = t.dataset.aba === chave;
      t.classList.toggle('ativo', ativa);
      t.setAttribute('aria-selected', ativa ? 'true' : 'false');
      t.tabIndex = ativa ? 0 : -1;
      if (ativa && focar) t.focus();
    });
    var painelAtivo = null;
    dlg.querySelectorAll('[data-painel]').forEach(function (p) {
      p.hidden = p.dataset.painel !== chave;
      if (!p.hidden) painelAtivo = p;
    });
    // Os botões Salvar/Cancelar só aparecem nas áreas que fazem parte do formulário principal
    var form = dlg.querySelector('[data-form-areas]');
    var acoes = dlg.querySelector('[data-acoes-form]');
    if (form && acoes) acoes.hidden = !(painelAtivo && form.contains(painelAtivo));
  }
  document.querySelectorAll('[data-dialogo-areas]').forEach(function (dlg) {
    var abas = Array.prototype.slice.call(dlg.querySelectorAll('[role=tab]'));
    abas.forEach(function (t, i) {
      t.addEventListener('click', function () { mostrarArea(dlg, t.dataset.aba, false); });
      t.addEventListener('keydown', function (e) {
        var alvo = null;
        if (e.key === 'ArrowRight') alvo = abas[(i + 1) % abas.length];
        else if (e.key === 'ArrowLeft') alvo = abas[(i - 1 + abas.length) % abas.length];
        else if (e.key === 'Home') alvo = abas[0];
        else if (e.key === 'End') alvo = abas[abas.length - 1];
        if (alvo) { e.preventDefault(); mostrarArea(dlg, alvo.dataset.aba, true); }
      });
    });
    // Campo inválido em outra área (ex.: CPF ao salvar na área Senha): mostra a área dele antes do aviso do navegador
    var form = dlg.querySelector('[data-form-areas]');
    if (form) {
      form.addEventListener('invalid', function (e) {
        var painel = e.target.closest('[data-painel]');
        if (painel && painel.hidden) mostrarArea(dlg, painel.dataset.painel, false);
      }, true);
    }
  });

  // ---------- Perfil de acesso no modal do usuário: resumo das funções e campo Equipe ----------
  function atualizarPerfil(dlg) {
    var sel = dlg.querySelector('[data-perfil-acesso]');
    if (!sel) return;
    var op = sel.options[sel.selectedIndex];
    var texto = dlg.querySelector('[data-resumo-texto]');
    if (texto) texto.textContent = op && op.value ? op.dataset.funcoes : 'escolha um perfil.';
    var equipe = dlg.querySelector('[data-campo-equipe]');
    if (equipe) {
      var atende = !!(op && op.dataset.atende);
      equipe.hidden = !atende;
      equipe.querySelector('select').required = atende;
    }
  }
  document.querySelectorAll('[data-perfil-acesso]').forEach(function (sel) {
    var dlg = sel.closest('dialog');
    sel.addEventListener('change', function () { atualizarPerfil(dlg); });
    atualizarPerfil(dlg);
  });

  // ---------- Funções do perfil: caixa da área marca todas; dependências (data-requer) ----------
  function caixas(grupo) {
    return Array.prototype.slice.call(grupo.querySelectorAll('input[name=funcoes][type=checkbox]'));
  }
  function atualizarDependencias(form) {
    form.querySelectorAll('input[data-requer]').forEach(function (c) {
      var base = form.querySelector('input[name=funcoes][type=checkbox][value="' + c.dataset.requer + '"]');
      var liberada = !!(base && base.checked);
      if (!liberada) c.checked = false;
      c.disabled = !liberada;
      c.closest('label').classList.toggle('desabilitada', !liberada);
    });
  }
  function atualizarGrupo(grupo) {
    var form = grupo.closest('form');
    if (form) atualizarDependencias(form);
    var todas = caixas(grupo);
    var marcadas = todas.filter(function (c) { return c.checked; }).length;
    var mestre = grupo.querySelector('[data-marcar-grupo]');
    mestre.checked = marcadas === todas.length;
    mestre.indeterminate = marcadas > 0 && marcadas < todas.length;
  }
  document.querySelectorAll('[data-grupo-funcoes]').forEach(function (grupo) {
    var form = grupo.closest('form');
    grupo.querySelector('[data-marcar-grupo]').addEventListener('change', function (e) {
      var marcar = e.target.checked;
      // Desabilitada sem dependência = travada (função Perfis de acesso no seu próprio perfil)
      caixas(grupo).forEach(function (c) { if (!(c.disabled && !c.dataset.requer)) c.checked = marcar; });
      // Primeiro as funções base, depois as que dependem delas
      caixas(grupo).forEach(function (c) { if (c.dataset.requer && marcar) { c.disabled = false; c.checked = true; } });
      form.querySelectorAll('[data-grupo-funcoes]').forEach(atualizarGrupo);
    });
    caixas(grupo).forEach(function (c) {
      c.addEventListener('change', function () { form.querySelectorAll('[data-grupo-funcoes]').forEach(atualizarGrupo); });
    });
    atualizarGrupo(grupo);
  });

  // ---------- Busca na tabela (data-filtro-tabela="id da tabela") ----------
  document.querySelectorAll('[data-filtro-tabela]').forEach(function (campo) {
    var tabela = document.getElementById(campo.dataset.filtroTabela);
    var vazio = document.querySelector('[data-filtro-vazio="' + campo.dataset.filtroTabela + '"]');
    if (!tabela) return;
    var normalizar = function (t) { return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
    campo.addEventListener('input', function () {
      var termo = normalizar(campo.value.trim());
      var visiveis = 0;
      tabela.querySelectorAll('tbody tr').forEach(function (tr) {
        var mostra = !termo || normalizar(tr.textContent).indexOf(termo) >= 0;
        tr.hidden = !mostra;
        if (mostra) visiveis += 1;
      });
      if (vazio) vazio.hidden = visiveis > 0;
    });
  });
})();
