// Tela inicial das Apresentações: miniaturas das capas, pastas (criar, renomear) e mover (menu ou arrastar o cartão)
(function () {
  var cartoes = document.getElementById('apres-cartoes');
  var dlgPasta = document.getElementById('dlg-pasta');
  var dlgMover = document.getElementById('dlg-mover');
  var formMover = document.getElementById('form-mover');

  if (cartoes) {
    var medir = function () { var m = cartoes.querySelector('.edap-mini'); if (m && m.clientWidth) cartoes.style.setProperty('--mini', m.clientWidth / 960); };
    new ResizeObserver(medir).observe(cartoes);
    medir();
  }

  document.addEventListener('click', function (e) {
    var pasta = e.target.closest('[data-pasta]');
    var mover = e.target.closest('[data-mover]');
    var menu = e.target.closest('.menu-pontos');
    if (pasta) {
      var f = dlgPasta.querySelector('form');
      f.action = pasta.dataset.pasta;
      f.elements.nome.value = pasta.dataset.nome;
      dlgPasta.querySelector('[data-titulo]').textContent = pasta.dataset.dialogo || (pasta.dataset.nome ? 'Renomear pasta' : 'Nova pasta');
      f.elements.nome.maxLength = pasta.dataset.dialogo ? 120 : 60;
      dlgPasta.showModal();
      f.elements.nome.select();
    }
    if (mover) { formMover.action = '/apresentacoes/' + mover.dataset.mover + '/pasta'; dlgMover.showModal(); }
    if ((pasta || mover) && menu) menu.open = false;
    var d = e.target.closest('dialog');
    if (d && (e.target === d || e.target.closest('[data-fechar]'))) d.close();
  });

  // Arrastar o cartão para uma pasta
  var arrastado = null;
  var limpar = function () { document.querySelectorAll('.apres-pastas .alvo, .apres-cartao.arrastando').forEach(function (x) { x.classList.remove('alvo', 'arrastando'); }); };
  document.addEventListener('dragstart', function (e) {
    var c = e.target.closest && e.target.closest('.apres-cartao[draggable="true"]');
    if (!c) return;
    arrastado = c.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', arrastado);
    c.classList.add('arrastando');
  });
  document.addEventListener('dragover', function (e) {
    if (!arrastado) return;
    var p = e.target.closest('[data-soltar]');
    document.querySelectorAll('.apres-pastas .alvo').forEach(function (x) { if (x !== p) x.classList.remove('alvo'); });
    if (p) { e.preventDefault(); p.classList.add('alvo'); }
  });
  document.addEventListener('drop', function (e) {
    var p = arrastado && e.target.closest('[data-soltar]');
    if (!p) return;
    e.preventDefault();
    formMover.action = '/apresentacoes/' + arrastado + '/pasta';
    var campo = document.createElement('input');
    campo.type = 'hidden';
    campo.name = 'pasta';
    campo.value = p.dataset.soltar;
    formMover.appendChild(campo);
    formMover.submit();
  });
  document.addEventListener('dragend', function () { arrastado = null; limpar(); });
})();
