// Triagem: cada nível mostra só as opções do nível acima (categoria › subcategoria › item).
// O campo Item só aparece quando a subcategoria escolhida tem itens.
(function () {
  var cat = document.getElementById('categoria');
  var sub = document.getElementById('subcategoria');
  var item = document.getElementById('item');
  var campoItem = document.getElementById('campo-item');
  if (!cat || !sub) return;

  // Mostra só as opções cujo data-pai é o valor escolhido no nível acima; devolve quantas ficaram visíveis
  function filtrar(select, paiId) {
    var visiveis = 0;
    Array.prototype.forEach.call(select.options, function (o) {
      if (!o.dataset.pai) return;
      var mostra = paiId !== '' && o.dataset.pai === paiId;
      o.hidden = !mostra;
      o.disabled = !mostra;
      if (mostra) visiveis++;
      if (!mostra && o.selected) select.value = '';
    });
    return visiveis;
  }

  function atualizar() {
    filtrar(sub, cat.value);
    if (item) {
      var qtd = filtrar(item, sub.value);
      if (campoItem) campoItem.hidden = qtd === 0;
    }
  }

  cat.addEventListener('change', atualizar);
  sub.addEventListener('change', atualizar);
  atualizar();
})();

// Novo andamento > "Transferência": mostra equipe e pessoa de destino, esconde o prazo e exige o motivo.
// A lista de pessoas mostra só quem atende na equipe escolhida (sem JavaScript, vem em grupos por equipe).
(function () {
  var form = document.getElementById('form-andamento');
  var campo = form && form.querySelector('[data-transferencia]');
  if (!campo) return;
  var status = form.elements.status_id;
  var selEquipe = campo.querySelector('[data-transf-equipe]');
  var selPessoa = campo.querySelector('[data-transf-pessoa]');
  var texto = form.elements.texto;
  var rotulo = form.querySelector('[data-rotulo-texto]');
  var botao = form.querySelector('[data-botao-andamento] span:last-child');
  var original = { rotulo: rotulo.textContent, placeholder: texto.placeholder, botao: botao ? botao.textContent : '' };
  var porEquipe = {};
  Array.prototype.forEach.call(selPessoa.querySelectorAll('optgroup'), function (g) {
    porEquipe[g.dataset.equipe] = Array.prototype.map.call(g.querySelectorAll('option'), function (o) {
      return { id: o.value, nome: o.textContent };
    });
  });
  var ninguem = selPessoa.options[0];
  function montarPessoas() {
    var atual = selPessoa.value;
    var lista = porEquipe[selEquipe.value] || [];
    while (selPessoa.firstChild) selPessoa.removeChild(selPessoa.firstChild);
    selPessoa.appendChild(ninguem);
    lista.forEach(function (p) {
      var o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.nome;
      selPessoa.appendChild(o);
    });
    selPessoa.value = lista.some(function (p) { return p.id === atual; }) ? atual : '';
  }
  function aplicar() {
    var transf = status.value === 'transferencia';
    campo.hidden = !transf;
    campo.disabled = !transf;
    form.querySelectorAll('[data-so-andamento]').forEach(function (el) {
      el.hidden = transf;
      el.querySelectorAll('input').forEach(function (i) { i.disabled = transf; });
    });
    texto.required = transf;
    texto.placeholder = transf ? texto.dataset.transfPlaceholder : original.placeholder;
    rotulo.textContent = transf ? rotulo.dataset.transf : original.rotulo;
    if (botao) botao.textContent = transf ? botao.parentNode.dataset.transf : original.botao;
  }
  status.addEventListener('change', aplicar);
  selEquipe.addEventListener('change', montarPessoas);
  form.addEventListener('reset', function () { setTimeout(function () { montarPessoas(); aplicar(); }, 0); });
  montarPessoas();
  aplicar();
})();

// Concluir uma demanda que não está na Voalle: modal "Deseja encerrar mesmo assim?" (Sim, encerrar = só no sistema;
// Vincular à Voalle = integrar e concluir; X, Esc ou clique fora = fecha sem concluir)
(function () {
  var form = document.getElementById('form-andamento');
  var dlg = document.getElementById('dlg-integrar');
  if (!form || !dlg || !form.hasAttribute('data-perguntar-integracao')) return;
  var campo = form.elements.integrar_voalle;
  var decidido = false;
  form.addEventListener('submit', function (e) {
    var op = form.elements.status_id.options[form.elements.status_id.selectedIndex];
    if (decidido || !op || !op.hasAttribute('data-encerra')) return;
    // Triagem com erro na Voalle: o aviso dessa triagem vem primeiro (ver abaixo)
    if (form.hasAttribute('data-triagem-erro') && form.elements.confirmar_triagem_voalle.value !== '1') return;
    if (!form.checkValidity()) return;
    e.preventDefault();
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  });
  dlg.addEventListener('click', function (e) {
    var b = e.target.closest('[data-integrar]');
    if (!b && e.target !== dlg) return;
    var v = b ? b.dataset.integrar : '';
    dlg.close();
    if (v === '') return; // fechar (X ou clique fora)
    campo.value = v;
    decidido = true;
    if (form.requestSubmit) form.requestSubmit(); else form.submit();
  });
  dlg.addEventListener('close', function () { if (!decidido) campo.value = ''; });
})();

// Concluir com a triagem não concluída na Voalle (erro guardado): aviso com o motivo e opção de encerrar mesmo assim.
// Depois da confirmação, o formulário é reenviado e segue para o modal de integração (se houver).
(function () {
  var form = document.getElementById('form-andamento');
  var dlg = document.getElementById('dlg-triagem-voalle');
  if (!form || !dlg || !form.hasAttribute('data-triagem-erro')) return;
  var campo = form.elements.confirmar_triagem_voalle;
  var confirmado = false;
  form.addEventListener('submit', function (e) {
    var op = form.elements.status_id.options[form.elements.status_id.selectedIndex];
    if (confirmado || !op || !op.hasAttribute('data-encerra')) return;
    if (!form.checkValidity()) return;
    e.preventDefault();
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  });
  dlg.addEventListener('click', function (e) {
    var b = e.target.closest('[data-triagem-voalle]');
    if (!b && e.target !== dlg) return;
    dlg.close();
    if (!b || b.dataset.triagemVoalle !== '1') return; // Cancelar, X ou clique fora: não conclui
    campo.value = '1';
    confirmado = true;
    if (form.requestSubmit) form.requestSubmit(); else form.submit();
  });
})();

// Diálogos simples (triagem, andamento, apontamento, solicitante, excluir): [data-abrir-dialogo="id"] abre;
// [data-fechar-dialogo] (ou clique no fundo) fecha. O menu ⋯ fecha ao clicar fora.
(function () {
  document.addEventListener('click', function (e) {
    document.querySelectorAll('details.menu-pontos[open]').forEach(function (d) { if (!d.contains(e.target)) d.open = false; });
  });
  document.querySelectorAll('[data-abrir-dialogo]').forEach(function (b) {
    var dlg = document.getElementById(b.dataset.abrirDialogo);
    if (!dlg) return;
    b.addEventListener('click', function () {
      var menu = b.closest('details'); // item do menu ⋯: fecha o menu
      if (menu) menu.open = false;
      if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
      var primeiro = dlg.querySelector('select, input:not([type=hidden]), textarea');
      if (primeiro) primeiro.focus();
    });
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg || e.target.closest('[data-fechar-dialogo]')) dlg.close();
    });
  });
})();
