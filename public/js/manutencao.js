// Lembrete de manutenção (só admin): abre o modal com as instruções ao entrar e pelo botão "Ver instruções".
(function () {
  var dlg = document.getElementById('dlg-manutencao');
  if (!dlg) return;
  function abrir() {
    if (dlg.open) return;
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  }
  document.querySelectorAll('[data-abrir-manutencao]').forEach(function (b) { b.addEventListener('click', abrir); });
  dlg.addEventListener('click', function (e) {
    if (e.target === dlg || e.target.closest('[data-fechar-dialogo]')) dlg.close();
  });
  if (dlg.hasAttribute('data-abrir-ao-carregar')) abrir();
})();
