// Administração > Equipes: etapa Integrantes do modal da equipe. Adicionar abre o seletor (vários, sem quem já está);
// tirar remove a linha. Os inputs hidden "integrantes" vão no Salvar; Cancelar (reset do formulário) volta ao que era.
(function () {
  var fonte = JSON.parse((document.getElementById('fonte-pessoas') || { textContent: '{"itens":[]}' }).textContent);
  var porId = {};
  fonte.itens.forEach(function (p) { porId[p.id] = p; });
  var normalizar = function (t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };

  document.querySelectorAll('[data-integrantes-painel]').forEach(function (painel) {
    var corpo = painel.querySelector('[data-integrantes]');
    var vazio = painel.querySelector('[data-integrantes-vazio]');
    var busca = painel.querySelector('[data-busca-integrantes]');
    var inicial = corpo.innerHTML;
    function ids() {
      return Array.prototype.slice.call(corpo.querySelectorAll('input[name=integrantes]')).map(function (i) { return Number(i.value); });
    }
    function filtrar() {
      var termo = normalizar(busca.value.trim());
      var linhas = corpo.querySelectorAll('tr');
      var visiveis = 0;
      linhas.forEach(function (tr) {
        tr.hidden = !!termo && normalizar(tr.dataset.busca).indexOf(termo) < 0;
        if (!tr.hidden) visiveis += 1;
      });
      vazio.hidden = visiveis > 0;
      vazio.textContent = linhas.length ? 'Nenhum integrante com essa pesquisa.' : 'Nenhum integrante.';
    }
    function celula(texto) {
      var td = document.createElement('td');
      td.textContent = texto || '–';
      return td;
    }
    function linha(p) {
      var tr = document.createElement('tr');
      tr.dataset.id = p.id;
      tr.dataset.busca = [p.nome].concat(p.valores || []).join(' ');
      tr.className = 'integrante-novo';
      var nome = document.createElement('td');
      nome.appendChild(document.createTextNode(p.nome + ' '));
      var supSelo = document.createElement('span');
      supSelo.className = 'selo selo-supervisor';
      supSelo.title = 'Supervisor é integrante automaticamente';
      supSelo.textContent = 'Supervisor';
      supSelo.hidden = true;
      nome.appendChild(supSelo);
      var selo = document.createElement('span');
      selo.className = 'selo selo-ok';
      selo.textContent = 'Novo';
      nome.appendChild(selo);
      var h = document.createElement('input');
      h.type = 'hidden';
      h.name = 'integrantes';
      h.value = p.id;
      nome.appendChild(h);
      tr.appendChild(nome);
      tr.appendChild(celula((p.valores || [])[0]));
      tr.appendChild(celula((p.valores || [])[1]));
      var acoes = document.createElement('td');
      acoes.className = 'col-acoes';
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'icone-botao escuro';
      b.dataset.tirarIntegrante = '';
      b.title = 'Tirar da equipe';
      b.setAttribute('aria-label', 'Tirar ' + p.nome + ' da equipe');
      b.innerHTML = '<span class="material-symbols-outlined">link_off</span>';
      acoes.appendChild(b);
      tr.appendChild(acoes);
      return tr;
    }
    painel.querySelector('[data-adicionar-integrantes]').addEventListener('click', function () {
      window.abrirSeletor({
        titulo: 'Selecione os integrantes', fonte: 'fonte-pessoas', multiplo: true, excluir: ids(), rotuloConfirmar: 'Adicionar',
        aoConfirmar: function (novos) {
          novos.forEach(function (id) { if (porId[id]) corpo.appendChild(linha(porId[id])); });
          busca.value = '';
          filtrar();
        },
      });
    });
    corpo.addEventListener('click', function (e) {
      var b = e.target.closest('[data-tirar-integrante]');
      if (!b) return;
      b.closest('tr').remove();
      filtrar();
      painel.querySelector('[data-adicionar-integrantes]').focus();
    });
    busca.addEventListener('input', filtrar);
    // Supervisor é integrante automaticamente: quem vira supervisor (em Detalhes) entra aqui, fixo (sem o "tirar");
    // quem deixa de ser continua integrante, mas pode ser tirado
    var form = painel.closest('form');
    var campoSup = form.querySelector('[data-seletor-nome="supervisores"]');
    function sincronizarSupervisores() {
      if (!campoSup || !campoSup._seletor) return;
      var sup = campoSup._seletor.valores();
      sup.forEach(function (id) { if (!corpo.querySelector('tr[data-id="' + id + '"]') && porId[id]) corpo.appendChild(linha(porId[id])); });
      corpo.querySelectorAll('tr').forEach(function (tr) {
        var ehSup = sup.indexOf(Number(tr.dataset.id)) >= 0;
        tr.toggleAttribute('data-supervisor', ehSup);
        tr.querySelector('.selo-supervisor').hidden = !ehSup;
        tr.querySelector('[data-tirar-integrante]').hidden = ehSup;
      });
      filtrar();
    }
    if (campoSup) campoSup.addEventListener('seletor:mudou', sincronizarSupervisores);
    form.addEventListener('reset', function () {
      corpo.innerHTML = inicial;
      setTimeout(function () { busca.value = ''; filtrar(); }, 0);
    });
  });
})();
