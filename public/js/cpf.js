// Formata o CPF enquanto digita (000.000.000-00) em todos os campos .campo-cpf
(function () {
  function formatar(valor) {
    var d = String(valor || '').replace(/\D/g, '').slice(0, 11);
    if (d.length > 9) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/, '$1.$2.$3-$4');
    if (d.length > 6) return d.replace(/(\d{3})(\d{3})(\d{1,3})/, '$1.$2.$3');
    if (d.length > 3) return d.replace(/(\d{3})(\d{1,3})/, '$1.$2');
    return d;
  }
  Array.prototype.forEach.call(document.querySelectorAll('.campo-cpf'), function (campo) {
    campo.value = formatar(campo.value);
    campo.addEventListener('input', function () { campo.value = formatar(campo.value); });
  });
})();
