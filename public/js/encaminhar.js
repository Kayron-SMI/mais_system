// Abrir chamado: "Encaminhar para" mostra só quem atende na equipe escolhida.
// Sem JavaScript, a lista vem em grupos por equipe (o servidor confere que a pessoa atende na equipe escolhida).
(function () {
  var sel = document.querySelector('[data-encaminhar]');
  if (!sel) return;
  var form = sel.closest('form');
  var dica = form.querySelector('[data-encaminhar-dica]');
  // Guarda as pessoas de cada equipe (dos grupos do HTML) e o primeiro item ("Ninguém")
  var porEquipe = {};
  Array.prototype.forEach.call(sel.querySelectorAll('optgroup'), function (g) {
    porEquipe[g.dataset.equipe] = Array.prototype.map.call(g.querySelectorAll('option'), function (o) {
      return { id: o.value, nome: o.textContent, marcada: o.selected };
    });
  });
  var ninguem = sel.options[0];
  function equipeEscolhida() {
    var r = form.querySelector('input[name=equipe_id]:checked');
    return r ? r.value : '';
  }
  function montar(manterValor) {
    var atual = manterValor ? sel.value : '';
    var eq = equipeEscolhida();
    var lista = porEquipe[eq] || [];
    // Limpa tudo, inclusive os grupos por equipe (optgroup) da versão sem JavaScript
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    sel.appendChild(ninguem);
    lista.forEach(function (p) {
      var o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.nome;
      sel.appendChild(o);
    });
    sel.value = lista.some(function (p) { return p.id === atual; }) ? atual : '';
    sel.disabled = !eq || !lista.length;
    if (dica) {
      dica.textContent = !eq ? 'Escolha a equipe primeiro.'
        : !lista.length ? 'Ninguém atende nesta equipe ainda: a equipe define o responsável.'
          : 'Escolha alguém que atende na equipe para a demanda já chegar com responsável.';
    }
  }
  form.querySelectorAll('input[name=equipe_id]').forEach(function (r) {
    r.addEventListener('change', function () { montar(false); });
  });
  montar(true);
})();
