// Apresentações: baixar o .pptx (com indicador, porque montar leva um instante; também no editor) e os formulários de modelos por fetch
// (o CSRF vai no cabeçalho: o arquivo do modelo não passa pelo leitor de imagens global).
(function () {
  var dlg = document.getElementById('dlg-modelos');
  var barra = document.getElementById('carregando');

  function ocupado(botao, sim) {
    if (barra) barra.hidden = !sim;
    if (!botao) return;
    botao.classList.toggle('carregando-botao', sim);
    if (sim) botao.setAttribute('aria-busy', 'true'); else botao.removeAttribute('aria-busy');
  }
  function avisar(msg, tipo) { if (window.mostrarAviso) window.mostrarAviso(msg, tipo); else window.alert(msg); }

  document.addEventListener('click', function (e) {
    var abrir = e.target.closest('[data-abrir-modelos]');
    if (abrir) { dlg.showModal(); return; }
    var link = e.target.closest('a[data-gerar]');
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault();
    if (link.getAttribute('aria-busy')) return;
    ocupado(link, true);
    fetch(link.href, { credentials: 'same-origin' }).then(function (r) {
      var tipo = r.headers.get('content-type') || '';
      if (tipo.indexOf('json') >= 0) return r.json().then(function (j) { throw new Error(j.erro); });
      if (!r.ok || tipo.indexOf('presentation') < 0) throw new Error('Não foi possível gerar. Recarregue a página e tente de novo.');
      var nome = /filename\*=UTF-8''([^;]+)/.exec(r.headers.get('content-disposition') || '') || /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '');
      return r.blob().then(function (b) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(b);
        a.download = nome ? decodeURIComponent(nome[1]) : 'Apresentação.pptx';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
        avisar('Apresentação pronta: veja nos downloads.', 'ok');
      });
    }).catch(function (err) {
      avisar(err.name === 'TypeError' ? 'Sem conexão com o servidor. Tente de novo.' : err.message, 'erro');
    }).then(function () { ocupado(link, false); });
  });

  // Menus ⋯ fecham ao clicar fora, ao escolher uma opção ou com Esc
  document.addEventListener('click', function (e) { document.querySelectorAll('details.menu-pontos[open]').forEach(function (d) { if (!d.contains(e.target)) d.open = false; }); });
  document.addEventListener('keydown', function (e) { var d = e.key === 'Escape' && document.querySelector('details.menu-pontos[open]'); if (d) { d.open = false; d.querySelector('summary').focus(); } });

  if (!dlg) return; // o resto é da tela Nova apresentação
  var enviando = false;
  dlg.addEventListener('click', function (e) { if (!enviando && (e.target === dlg || e.target.closest('[data-fechar]'))) dlg.close(); });
  dlg.addEventListener('cancel', function (e) { if (enviando) e.preventDefault(); });
  dlg.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form.dataset.formModelo || e.defaultPrevented) return; // cancelado no pedido de confirmação
    e.preventDefault();
    if (enviando) return;
    enviando = true;
    var botao = form.querySelector('button');
    var erro = form.querySelector('[data-erro]');
    if (erro) erro.hidden = true;
    ocupado(botao, true);
    var dados = new FormData(form);
    fetch(form.action, {
      method: 'POST', credentials: 'same-origin', headers: { 'x-csrf-token': dados.get('_csrf'), 'x-resposta': 'json' },
      body: form.dataset.formModelo === 'importar' ? dados : new URLSearchParams(dados),
    }).then(function (r) { return r.json().catch(function () { return { ok: false, erro: 'Não foi possível salvar. Recarregue a página e tente de novo.' }; }); })
      .then(function (j) {
        if (!j.ok) throw new Error(j.erro);
        // Mantém o filtro da tela; o modelo novo já vem escolhido
        var u = new URL(location.href);
        if (j.modelo) u.searchParams.set('modelo', j.modelo);
        if (u.href === location.href) location.reload(); else location.href = u.href;
      })
      .catch(function (err) {
        enviando = false;
        ocupado(botao, false);
        var msg = err.name === 'TypeError' ? 'Sem conexão com o servidor. Tente de novo.' : err.message;
        if (!erro) { avisar(msg, 'erro'); return; }
        erro.lastElementChild.textContent = msg;
        erro.hidden = false;
        erro.scrollIntoView({ block: 'nearest' });
      });
  });
})();
