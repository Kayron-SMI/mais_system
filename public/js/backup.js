// Tela Administração > Backup: abre o diálogo de restauração e envia o .zip por fetch
// (o token CSRF vai no cabeçalho, porque o arquivo não passa pelo leitor de formulários global).
(function () {
  var dlg = document.getElementById('dlg-restaurar');
  if (!dlg) return;
  var form = dlg.querySelector('form[data-restaurar-backup]');
  var erro = form.querySelector('[data-erro-restaurar]');
  var progresso = form.querySelector('[data-progresso-restaurar]');
  var botao = form.querySelector('button:not([type=button])');
  var barra = document.getElementById('carregando');

  document.querySelectorAll('[data-abrir-dialogo="dlg-restaurar"]').forEach(function (b) {
    b.addEventListener('click', function () { dlg.showModal(); });
  });
  dlg.addEventListener('click', function (e) {
    if (form.dataset.enviando) return;
    if (e.target === dlg || e.target.closest('[data-fechar-dialogo]')) dlg.close();
  });
  dlg.addEventListener('cancel', function (e) { if (form.dataset.enviando) e.preventDefault(); });

  function mostrarErro(msg) {
    erro.lastChild.textContent = msg;
    erro.hidden = false;
    progresso.hidden = true;
    if (barra) barra.hidden = true;
    delete form.dataset.enviando;
    form.removeAttribute('aria-busy');
    botao.classList.remove('carregando-botao');
    botao.removeAttribute('aria-busy');
  }

  // Roda antes do tratamento geral de envio (app.js), por isso mostra a barra e o indicador por conta própria
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (form.dataset.enviando) return;
    form.dataset.enviando = '1';
    form.setAttribute('aria-busy', 'true');
    botao.classList.add('carregando-botao');
    botao.setAttribute('aria-busy', 'true');
    if (barra) barra.hidden = false;
    erro.hidden = true;
    progresso.hidden = false;
    var token = form.querySelector('input[name=_csrf]').value;
    fetch(form.action, {
      method: 'POST', credentials: 'same-origin', body: new FormData(form),
      headers: { 'x-csrf-token': token, 'x-resposta': 'json' },
    })
      .then(function (r) { return r.json().catch(function () { return { ok: false, erro: 'Resposta inesperada do servidor. Veja os logs do sistema.' }; }); })
      .then(function (j) {
        if (j && j.ok) { location.href = j.destino; return; }
        mostrarErro((j && j.erro) || 'A restauração falhou.');
      })
      .catch(function () { mostrarErro('Sem conexão com o servidor. Confira se o sistema está no ar e tente de novo.'); });
  });
})();
