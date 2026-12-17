// Formulários: botão "Copiar link" (data-copiar). Em http (sem HTTPS) o navegador não libera a área de
// transferência moderna; aí usa o método antigo, com um campo escondido.
(function () {
  function copiar(texto) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(texto);
    return new Promise(function (ok, falha) {
      var t = document.createElement('textarea');
      t.value = texto;
      t.setAttribute('readonly', '');
      t.style.position = 'fixed';
      t.style.opacity = '0';
      document.body.appendChild(t);
      t.select();
      var deu = false;
      try { deu = document.execCommand('copy'); } catch (e) { deu = false; }
      document.body.removeChild(t);
      if (deu) ok(); else falha();
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copiar]');
    if (!b) return;
    var original = b.innerHTML;
    copiar(b.getAttribute('data-copiar')).then(function () {
      b.innerHTML = '<span class="material-symbols-outlined">check</span>Link copiado';
    }, function () {
      window.prompt('Copie o link:', b.getAttribute('data-copiar'));
    }).then(function () {
      setTimeout(function () { b.innerHTML = original; }, 2000);
    });
  });
})();

// Configurações: "Uma resposta por pessoa" só vale com "Exigir login"
(function () {
  var login = document.querySelector('[data-exige-login]');
  var uma = document.querySelector('[data-uma-resposta]');
  if (!login || !uma) return;
  login.addEventListener('change', function () { uma.disabled = !login.checked; if (!login.checked) uma.checked = false; });
})();
