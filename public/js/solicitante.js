// Campos de solicitante (partials/campos-solicitante.ejs): nova demanda e Definir/Alterar solicitante.
// - "Outra pessoa": mostra e exige o nome;
// - pessoa cadastrada: sugere o setor do cadastro (dá para trocar);
// - "Sem solicitante": setor opcional e "Enviar para a Voalle" desligado (sem solicitante não há CPF para a Voalle).
(function () {
  document.querySelectorAll('[data-solicitante]').forEach(function (box) {
    var sel = box.querySelector('[data-sol-sel]');
    var externo = box.querySelector('[data-sol-externo]');
    var setor = box.querySelector('[data-sol-setor]');
    var form = box.closest('form');
    var voalle = form ? form.querySelector('[data-sol-voalle]') : null;
    var nomeExterno = externo ? externo.querySelector('input') : null;
    if (!sel) return;

    function aplicar() {
      var v = sel.value;
      if (externo && nomeExterno) {
        externo.hidden = v !== 'externo';
        nomeExterno.disabled = v !== 'externo';
        nomeExterno.required = v === 'externo';
      }
      if (setor) setor.required = v !== 'nenhum';
      // Setor sem abertura automática na Voalle (Cadastros > Setores) também desliga o envio
      var opSetor = setor ? setor.options[setor.selectedIndex] : null;
      var semAuto = !!(opSetor && opSetor.hasAttribute('data-sem-auto'));
      var aviso = form ? form.querySelector('[data-sol-aviso-setor]') : null;
      if (aviso) aviso.hidden = !semAuto || v === 'nenhum';
      var desligar = v === 'nenhum' || semAuto;
      if (voalle) {
        if (desligar && !voalle.disabled) {
          voalle.dataset.antes = voalle.checked ? '1' : '0';
          voalle.checked = false;
          voalle.disabled = true;
        } else if (!desligar && voalle.disabled) {
          voalle.disabled = false;
          voalle.checked = voalle.dataset.antes !== '0';
        }
      }
    }

    if (setor) setor.addEventListener('change', aplicar);
    sel.addEventListener('change', function () {
      var op = sel.options[sel.selectedIndex];
      if (op && op.dataset.setor && setor) setor.value = op.dataset.setor;
      aplicar();
      if (sel.value === 'externo' && nomeExterno) nomeExterno.focus();
    });
    aplicar();
  });
})();
