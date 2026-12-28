// Avisos de tela (lembretes de demandas...): modal no meio da tela, em qualquer página. Consulta ao abrir a página, a
// cada 20 s e ao voltar para a aba (também com a aba em segundo plano: o título da aba avisa). Mostra um por vez; o
// aviso só some quando a pessoa confirma, e a confirmação numa aba fecha o mesmo aviso nas outras.
(function () {
  var dlg = document.getElementById('dlg-avisos');
  if (!dlg || !window.fetch) return;
  var csrf = dlg.dataset.csrf;
  var fila = [];
  var atual = null;
  var ocupado = false;
  var tituloAntes = null;
  var el = function (nome) { return dlg.querySelector('[data-aviso="' + nome + '"]'); };

  function marcarTitulo(liga) {
    if (liga && document.hidden && tituloAntes === null) {
      tituloAntes = document.title;
      document.title = '⏰ ' + atual.titulo + ': ' + atual.mensagem;
    } else if (!liga && tituloAntes !== null) {
      document.title = tituloAntes;
      tituloAntes = null;
    }
  }
  function escrever(nome, texto) { var e = el(nome); e.textContent = texto || ''; e.hidden = !texto; }

  function mostrar() {
    if (!fila.length) {
      atual = null;
      marcarTitulo(false);
      if (dlg.open) dlg.close();
      return;
    }
    var mudou = !atual || atual.chave !== fila[0].chave;
    atual = fila[0];
    el('icone').textContent = atual.icone;
    escrever('titulo', atual.titulo);
    escrever('mensagem', atual.mensagem);
    escrever('detalhe', atual.detalhe);
    escrever('rodape', atual.rodape);
    escrever('contagem', fila.length > 1 ? 'Mais ' + (fila.length - 1) + (fila.length > 2 ? ' avisos' : ' aviso') + ' depois deste' : '');
    el('abrir').hidden = !atual.link;
    el('abrir-rotulo').textContent = atual.linkRotulo || 'Abrir';
    el('desativar').hidden = !atual.desativa;
    if (!dlg.open) {
      if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    }
    // Foco na mensagem, não no botão: quem estava digitando não confirma o aviso sem querer (Enter ou espaço)
    if (mudou) el('mensagem').focus();
    marcarTitulo(true);
  }

  function receber(d) {
    if (!d || !d.avisos) return;
    fila = d.avisos;
    mostrar();
  }

  function consultar() {
    if (ocupado) return;
    ocupado = true;
    fetch('/avisos', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok && !r.redirected ? r.json() : null; })
      .then(receber)
      .catch(function () {})
      .then(function () { ocupado = false; });
  }

  function responder(acao, destino) {
    if (!atual || ocupado) return;
    ocupado = true;
    dlg.classList.add('salvando');
    fetch('/avisos/' + atual.chave + '/' + acao, { method: 'POST', credentials: 'same-origin', headers: { 'x-csrf-token': csrf } })
      .then(function (r) { if (!r.ok) throw new Error('falha'); return r.json(); })
      .then(function (d) { if (destino) window.location.href = destino; else receber(d); })
      .catch(function () { if (window.mostrarAviso) window.mostrarAviso('Não foi possível confirmar o aviso. Tente de novo.', 'erro'); })
      .then(function () { ocupado = false; dlg.classList.remove('salvando'); });
  }

  el('visto').addEventListener('click', function () { responder('visto'); });
  el('desativar').addEventListener('click', function () { responder('desativar'); });
  el('abrir').addEventListener('click', function () { responder('visto', atual && atual.link); });
  dlg.addEventListener('cancel', function (e) { e.preventDefault(); responder('visto'); }); // Esc = Entendi

  consultar();
  setInterval(consultar, 20000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { marcarTitulo(false); consultar(); } });
})();
