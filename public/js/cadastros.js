// Administração > Usuários, Cadastros pendentes, Perfis de acesso e Equipes: modais de edição, áreas (abas) do modal, resumo do perfil,
// marcar todas as funções de uma área, funções que dependem de outra, gaveta de visualização e filtros da tabela.
(function () {
  // ---------- Modais: [data-abrir-dialogo="id"] abre; [data-fechar-dialogo] ou clique no fundo fecha ----------
  // area: abre direto numa área do modal (ex.: [data-area="integrantes"] no botão)
  function abrir(dlg, area) {
    var primeira = dlg.querySelector('[role=tab]');
    if (primeira) mostrarArea(dlg, area && dlg.querySelector('[role=tab][data-aba="' + area + '"]') ? area : primeira.dataset.aba, false);
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    var campo = dlg.querySelector('[role=tabpanel]:not([hidden]) input:not([type=hidden]):not([disabled]):not(.seletor-validacao), [role=tabpanel]:not([hidden]) select, form input:not([type=hidden]):not([disabled]):not(.seletor-validacao)');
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
    if (!dlg) return;
    b.addEventListener('click', function () {
      // Editar dentro da gaveta de visualização: fecha a gaveta e abre o modal
      var origem = b.closest('dialog[open]');
      if (origem && origem !== dlg) origem.close();
      abrir(dlg, b.dataset.area);
    });
  });
  document.querySelectorAll('dialog[id^="dlg-usuario-"], dialog[id^="dlg-perfil-"], dialog[id^="dlg-ver-"], dialog[id^="dlg-cadastro-"], dialog[id^="dlg-equipe-"]').forEach(function (dlg) {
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
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') alvo = abas[(i + 1) % abas.length];
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') alvo = abas[(i - 1 + abas.length) % abas.length];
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

  // ---------- Perfil de acesso no modal do usuário: resumo das funções ----------
  function atualizarPerfil(dlg) {
    var sel = dlg.querySelector('[data-perfil-acesso]');
    if (!sel) return;
    var op = sel.options[sel.selectedIndex];
    var texto = dlg.querySelector('[data-resumo-texto]');
    if (texto) texto.textContent = op && op.value ? op.dataset.funcoes : 'escolha um perfil.';
  }
  // Equipes da pessoa (seletor): a principal não aparece em "Também faz parte de" (já conta) e sai de lá se estava
  function atualizarEquipes(box) {
    var principal = box.querySelector('[data-equipe-principal]');
    var outras = box.querySelector('[data-equipes-outras]');
    if (!principal || !outras || !principal._seletor || !outras._seletor) return;
    var p = principal._seletor.valores();
    outras._seletor.excluir = p;
    var atuais = outras._seletor.valores();
    if (atuais.some(function (id) { return p.indexOf(id) >= 0; })) {
      outras._seletor.definir(atuais.filter(function (id) { return p.indexOf(id) < 0; }));
    }
  }
  document.querySelectorAll('[data-campo-equipes]').forEach(function (box) {
    var principal = box.querySelector('[data-equipe-principal]');
    if (principal) principal.addEventListener('seletor:mudou', function () { atualizarEquipes(box); });
    atualizarEquipes(box);
  });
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
      // data-requer: uma ou mais funções separadas por espaço (basta uma estar marcada)
      var liberada = c.dataset.requer.split(' ').some(function (chave) {
        var base = form.querySelector('input[name=funcoes][type=checkbox][value="' + chave + '"]');
        return !!(base && base.checked);
      });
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

  // ---------- Filtros da tabela ([data-filtros-tabela="id"], campos [data-filtro]) ----------
  // busca: texto em data-busca (ou na linha); os outros: valor igual ao data-<filtro> da linha
  // (data-situacao aceita vários valores separados por espaço). Os filtros se somam.
  document.querySelectorAll('[data-filtros-tabela]').forEach(function (barra) {
    var id = barra.dataset.filtrosTabela;
    var tabela = document.getElementById(id);
    if (!tabela) return;
    var vazio = document.querySelector('[data-filtro-vazio="' + id + '"]');
    var contagem = document.querySelector('[data-filtro-contagem="' + id + '"]');
    var limpar = barra.querySelector('[data-limpar-filtros]');
    var campos = Array.prototype.slice.call(barra.querySelectorAll('[data-filtro]'));
    var linhas = Array.prototype.slice.call(tabela.querySelectorAll('tbody tr'));
    var normalizar = function (t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
    function aplicar() {
      var ativos = campos.filter(function (c) { return c.value.trim() !== ''; });
      var visiveis = 0;
      linhas.forEach(function (tr) {
        var mostra = ativos.every(function (c) {
          var valor = c.value.trim();
          if (c.dataset.filtro === 'busca') return normalizar(tr.dataset.busca || tr.textContent).indexOf(normalizar(valor)) >= 0;
          return (tr.dataset[c.dataset.filtro] || '').split(' ').indexOf(valor) >= 0;
        });
        tr.hidden = !mostra;
        if (mostra) visiveis += 1;
      });
      if (vazio) vazio.hidden = visiveis > 0;
      if (contagem) contagem.textContent = ativos.length ? visiveis + ' de ' + linhas.length : String(linhas.length);
      if (limpar) limpar.hidden = !ativos.length;
    }
    campos.forEach(function (c) { c.addEventListener(c.tagName === 'SELECT' ? 'change' : 'input', aplicar); });
    if (limpar) limpar.addEventListener('click', function () { campos.forEach(function (c) { c.value = ''; }); aplicar(); campos[0].focus(); });
    aplicar(); // o navegador pode ter guardado os filtros ao voltar para a página
  });

})();
