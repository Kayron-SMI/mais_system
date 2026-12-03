// Triagem: cada nível mostra só as opções do nível acima (categoria › subcategoria › item).
// O campo Item só aparece quando a subcategoria escolhida tem itens.
(function () {
  var cat = document.getElementById('categoria');
  var sub = document.getElementById('subcategoria');
  var item = document.getElementById('item');
  var campoItem = document.getElementById('campo-item');
  if (!cat || !sub) return;

  // Mostra só as opções cujo data-pai é o valor escolhido no nível acima; devolve quantas ficaram visíveis
  function filtrar(select, paiId) {
    var visiveis = 0;
    Array.prototype.forEach.call(select.options, function (o) {
      if (!o.dataset.pai) return;
      var mostra = paiId !== '' && o.dataset.pai === paiId;
      o.hidden = !mostra;
      o.disabled = !mostra;
      if (mostra) visiveis++;
      if (!mostra && o.selected) select.value = '';
    });
    return visiveis;
  }

  function atualizar() {
    filtrar(sub, cat.value);
    if (item) {
      var qtd = filtrar(item, sub.value);
      if (campoItem) campoItem.hidden = qtd === 0;
    }
  }

  cat.addEventListener('change', atualizar);
  sub.addEventListener('change', atualizar);
  atualizar();
})();

// Concluir uma demanda que não está na Voalle: modal "Deseja encerrar mesmo assim?" (Sim, encerrar = só no sistema;
// Vincular à Voalle = integrar e concluir; X, Esc ou clique fora = fecha sem concluir)
(function () {
  var form = document.getElementById('form-andamento');
  var dlg = document.getElementById('dlg-integrar');
  if (!form || !dlg || !form.hasAttribute('data-perguntar-integracao')) return;
  var campo = form.elements.integrar_voalle;
  var decidido = false;
  form.addEventListener('submit', function (e) {
    var op = form.elements.status_id.options[form.elements.status_id.selectedIndex];
    if (decidido || !op || !op.hasAttribute('data-encerra')) return;
    if (!form.checkValidity()) return;
    e.preventDefault();
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  });
  dlg.addEventListener('click', function (e) {
    var b = e.target.closest('[data-integrar]');
    if (!b && e.target !== dlg) return;
    var v = b ? b.dataset.integrar : '';
    dlg.close();
    if (v === '') return; // fechar (X ou clique fora)
    campo.value = v;
    decidido = true;
    if (form.requestSubmit) form.requestSubmit(); else form.submit();
  });
  dlg.addEventListener('close', function () { if (!decidido) campo.value = ''; });
})();

// Diálogos simples (triagem, andamento, apontamento, solicitante, excluir): [data-abrir-dialogo="id"] abre;
// [data-fechar-dialogo] (ou clique no fundo) fecha. O menu ⋯ fecha ao clicar fora.
(function () {
  document.addEventListener('click', function (e) {
    document.querySelectorAll('details.menu-pontos[open]').forEach(function (d) { if (!d.contains(e.target)) d.open = false; });
  });
  document.querySelectorAll('[data-abrir-dialogo]').forEach(function (b) {
    var dlg = document.getElementById(b.dataset.abrirDialogo);
    if (!dlg) return;
    b.addEventListener('click', function () {
      var menu = b.closest('details'); // item do menu ⋯: fecha o menu
      if (menu) menu.open = false;
      if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
      var primeiro = dlg.querySelector('select, input:not([type=hidden]), textarea');
      if (primeiro) primeiro.focus();
    });
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg || e.target.closest('[data-fechar-dialogo]')) dlg.close();
    });
  });
})();
