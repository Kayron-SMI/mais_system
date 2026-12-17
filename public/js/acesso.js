// Tela pública de cadastro: mostra a descrição do perfil escolhido (numa linha só, para o cartão não mudar de tamanho)
// e confere a confirmação da senha antes de enviar (o servidor confere de novo).
(function () {
  var form = document.querySelector('[data-form-cadastro]');
  if (!form) return;
  var perfil = form.querySelector('[data-perfil-cadastro]');
  var descricao = form.querySelector('[data-perfil-descricao]');
  function atualizar() {
    var op = perfil.options[perfil.selectedIndex];
    if (descricao) {
      var texto = (op && op.value && op.dataset.descricao) || 'Define o que você pode fazer no sistema.';
      descricao.textContent = texto;
      descricao.title = texto;
    }
  }
  perfil.addEventListener('change', atualizar);
  atualizar();

  var senha = form.querySelector('input[name=senha]');
  var confirmar = form.querySelector('[data-confirmar-senha]');
  function conferir() {
    confirmar.setCustomValidity(confirmar.value && confirmar.value !== senha.value ? 'A confirmação não confere com a senha.' : '');
  }
  senha.addEventListener('input', conferir);
  confirmar.addEventListener('input', conferir);
})();
