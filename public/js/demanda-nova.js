// Nova demanda (atendente/admin): alterna entre "Pedir para uma equipe" e "Registrar um atendimento meu".
// Campos do modo escondido ficam desabilitados (não são enviados nem exigidos).
// Os campos de solicitante ficam em /js/solicitante.js.
(function () {
  var form = document.getElementById('form-nova');
  if (!form) return;

  function modo() {
    var m = form.querySelector('input[name="modo"]:checked');
    return m ? m.value : 'pedido';
  }
  function aplicar() {
    var atual = modo();
    form.dataset.modo = atual;
    form.querySelectorAll('[data-so-modo]').forEach(function (el) {
      var ativo = el.dataset.soModo === atual;
      el.hidden = !ativo;
      if (el.tagName === 'FIELDSET') el.disabled = !ativo;
    });
  }

  form.querySelectorAll('input[name="modo"]').forEach(function (r) { r.addEventListener('change', aplicar); });
  aplicar();
})();
