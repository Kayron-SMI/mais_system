// Campos de solicitante (partials/campos-solicitante.ejs): nova demanda e Definir/Alterar solicitante.
// - "Outra pessoa": mostra e exige o nome;
// - pessoa cadastrada: sugere a equipe principal do cadastro (dá para trocar);
// - "Sem solicitante": equipe opcional e "Enviar para a Voalle" desligado (sem solicitante não há CPF para a Voalle).
(function () {
  document.querySelectorAll('[data-solicitante]').forEach(function (box) {
    var sel = box.querySelector('[data-sol-sel]');
    var externo = box.querySelector('[data-sol-externo]');
    var equipe = box.querySelector('[data-sol-equipe]');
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
      if (equipe) equipe.required = v !== 'nenhum';
      // Equipe sem abertura automática na Voalle (Administração > Equipes) também desliga o envio
      var opEquipe = equipe ? equipe.options[equipe.selectedIndex] : null;
      var semAuto = !!(opEquipe && opEquipe.hasAttribute('data-sem-auto'));
      var aviso = form ? form.querySelector('[data-sol-aviso-equipe]') : null;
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

    if (equipe) equipe.addEventListener('change', aplicar);
    sel.addEventListener('change', function () {
      var op = sel.options[sel.selectedIndex];
      if (op && op.dataset.equipe && equipe) equipe.value = op.dataset.equipe;
      aplicar();
      if (sel.value === 'externo' && nomeExterno) nomeExterno.focus();
    });
    aplicar();
  });
})();
