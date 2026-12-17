// Seletor de itens cadastrados: modal "Selecione" com busca e tabela, para escolher um item (rádio) ou vários (caixas).
// É o jeito padrão de escolher algo cadastrado (pessoas, equipes) nos formulários de cadastro.
//
// window.abrirSeletor({ titulo, fonte, multiplo, selecionados: [ids], excluir: [ids], rotuloConfirmar, aoConfirmar(ids) })
//   fonte: id de um <script type="application/json"> ou o próprio objeto { colunas: ['Nome', ...], itens: [{ id, nome, valores: [...], icone }] }
//
// Campo de formulário ([data-campo-seletor], views/partials/campo-seletor.ejs): mostra os escolhidos como chips, grava os
// inputs hidden (name = data-nome) e abre o seletor pela lupa. Avisa as mudanças com o evento "seletor:mudou".
// el._seletor = { valores(), definir(ids), excluir: [] } para outros scripts (ex.: a equipe principal some das outras).
(function () {
  var fontes = {};
  function lerFonte(f) {
    if (f && typeof f === 'object') return f;
    if (!fontes[f]) {
      var el = document.getElementById(f);
      fontes[f] = el ? JSON.parse(el.textContent) : { colunas: ['Nome'], itens: [] };
    }
    return fontes[f];
  }
  var normalizar = function (t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  function el(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  function icone(nome) {
    var s = el('span', 'material-symbols-outlined', nome);
    s.setAttribute('aria-hidden', 'true');
    return s;
  }

  // ---------- Modal (um só por página, criado no primeiro uso) ----------
  var dlg = null;
  var atual = null;
  function montar() {
    dlg = el('dialog', 'dialogo dialogo-largo seletor');
    dlg.setAttribute('aria-labelledby', 'seletor-titulo');
    var corpo = el('div', 'dialogo-corpo');
    var h2 = el('h2');
    h2.id = 'seletor-titulo';
    h2.appendChild(icone('search'));
    h2.appendChild(el('span'));
    var fecharX = el('button', 'icone-botao escuro dialogo-fechar');
    fecharX.type = 'button';
    fecharX.setAttribute('aria-label', 'Fechar');
    fecharX.dataset.seletorCancelar = '';
    fecharX.appendChild(icone('close'));
    var busca = el('label', 'busca-tabela seletor-busca');
    busca.appendChild(icone('search'));
    var entrada = el('input');
    entrada.type = 'search';
    entrada.placeholder = 'Pesquisar...';
    entrada.setAttribute('aria-label', 'Pesquisar');
    entrada.autocomplete = 'off';
    busca.appendChild(entrada);
    var area = el('div', 'seletor-tabela');
    var tabela = el('table', 'tabela');
    tabela.appendChild(el('thead')).appendChild(el('tr'));
    tabela.appendChild(el('tbody'));
    area.appendChild(tabela);
    var vazio = el('p', 'vazio', 'Nada encontrado.');
    vazio.hidden = true;
    area.appendChild(vazio);
    var acoes = el('div', 'dialogo-acoes seletor-acoes');
    var contagem = el('span', 'seletor-contagem');
    contagem.setAttribute('aria-live', 'polite');
    var cancelar = el('button', 'botao secundario', 'Cancelar');
    cancelar.type = 'button';
    cancelar.dataset.seletorCancelar = '';
    var confirmar = el('button', 'botao');
    confirmar.type = 'button';
    confirmar.appendChild(icone('check'));
    confirmar.appendChild(el('span', '', 'Confirmar'));
    acoes.appendChild(contagem);
    acoes.appendChild(cancelar);
    acoes.appendChild(confirmar);
    [h2, fecharX, busca, area, acoes].forEach(function (x) { corpo.appendChild(x); });
    dlg.appendChild(corpo);
    document.body.appendChild(dlg);

    dlg.refs = { titulo: h2.lastChild, entrada: entrada, thead: tabela.tHead.rows[0], tbody: tabela.tBodies[0], vazio: vazio, contagem: contagem, confirmar: confirmar };
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg || e.target.closest('[data-seletor-cancelar]')) return fechar();
      var tr = e.target.closest('tbody tr');
      // Clique em qualquer ponto da linha marca o item (o próprio input e o rótulo já fazem isso sozinhos)
      if (tr && !e.target.closest('input, label')) tr.querySelector('input').click();
    });
    dlg.addEventListener('dblclick', function (e) {
      if (atual && !atual.multiplo && e.target.closest('tbody tr')) concluir();
    });
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); fechar(); }); // Esc fecha só o seletor
    dlg.addEventListener('change', contar);
    entrada.addEventListener('input', filtrar);
    entrada.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); var v = dlg.refs.tbody.querySelector('tr:not([hidden]) input'); if (v) v.focus(); }
    });
    confirmar.addEventListener('click', concluir);
  }
  function marcados() {
    return Array.prototype.slice.call(dlg.refs.tbody.querySelectorAll('input:checked')).map(function (i) { return Number(i.value); });
  }
  function contar() {
    var n = marcados().length;
    dlg.refs.contagem.textContent = atual && atual.multiplo ? (n === 1 ? '1 selecionado' : n + ' selecionados') : '';
    dlg.refs.tbody.querySelectorAll('tr').forEach(function (tr) { tr.classList.toggle('marcada', tr.querySelector('input').checked); });
  }
  function filtrar() {
    var termo = normalizar(dlg.refs.entrada.value.trim());
    var visiveis = 0;
    dlg.refs.tbody.querySelectorAll('tr').forEach(function (tr) {
      tr.hidden = !!termo && tr.dataset.busca.indexOf(termo) < 0;
      if (!tr.hidden) visiveis += 1;
    });
    dlg.refs.vazio.hidden = visiveis > 0;
  }
  function fechar() {
    if (dlg.open) dlg.close();
    var volta = atual && atual.voltar;
    atual = null;
    if (volta && volta.focus) volta.focus();
  }
  function concluir() {
    var op = atual;
    var ids = marcados();
    fechar();
    if (op && op.aoConfirmar) op.aoConfirmar(ids);
  }

  window.abrirSeletor = function (op) {
    if (!dlg) montar();
    var fonte = lerFonte(op.fonte);
    var excluir = (op.excluir || []).map(Number);
    var selecionados = (op.selecionados || []).map(Number);
    atual = { multiplo: !!op.multiplo, aoConfirmar: op.aoConfirmar, voltar: document.activeElement };
    var r = dlg.refs;
    r.titulo.textContent = op.titulo || 'Selecione';
    r.confirmar.lastChild.textContent = op.rotuloConfirmar || 'Confirmar';
    r.thead.innerHTML = '';
    var thMarca = el('th', 'seletor-marca');
    thMarca.appendChild(el('span', 'sr-only', 'Selecionar'));
    r.thead.appendChild(thMarca);
    (fonte.colunas || ['Nome']).forEach(function (c) { r.thead.appendChild(el('th', '', c)); });
    r.tbody.innerHTML = '';
    fonte.itens.forEach(function (item) {
      if (excluir.indexOf(item.id) >= 0) return;
      var tr = el('tr');
      var valores = item.valores || [];
      tr.dataset.busca = normalizar([item.nome].concat(valores).join(' '));
      var td = el('td', 'seletor-marca');
      var input = el('input');
      input.type = atual.multiplo ? 'checkbox' : 'radio';
      input.name = 'seletor-item';
      input.value = item.id;
      input.id = 'seletor-item-' + item.id;
      input.checked = selecionados.indexOf(item.id) >= 0;
      td.appendChild(input);
      tr.appendChild(td);
      var tdNome = el('td');
      var rotulo = el('label');
      rotulo.htmlFor = input.id;
      if (item.icone) rotulo.appendChild(icone(item.icone));
      rotulo.appendChild(document.createTextNode(item.nome));
      tdNome.appendChild(rotulo);
      tr.appendChild(tdNome);
      valores.forEach(function (v) { tr.appendChild(el('td', '', v === null || v === undefined || v === '' ? '–' : v)); });
      r.tbody.appendChild(tr);
    });
    r.entrada.value = '';
    filtrar();
    contar();
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    r.entrada.focus();
  };

  // ---------- Campo de formulário ----------
  function iniciarCampo(campo) {
    var nome = campo.dataset.nome;
    var multiplo = campo.dataset.multiplo === '1';
    var obrigatorio = campo.dataset.obrigatorio === '1';
    var caixa = campo.querySelector('[data-seletor-itens]');
    var validacao = campo.querySelector('[data-seletor-validacao]');
    var vazioTexto = campo.dataset.vazio || 'Nenhum';
    // Travados: ficam sempre e não têm o X (ex.: equipe que a pessoa supervisiona), menos os excluídos (ex.: a principal)
    var travados = (campo.dataset.travados || '').split(',').filter(Boolean).map(Number);
    // Nomes conhecidos: os da fonte e os que vieram do servidor (ex.: uma equipe inativa já escolhida)
    var nomes = {};
    lerFonte(campo.dataset.fonte).itens.forEach(function (i) { nomes[i.id] = { nome: i.nome, icone: i.icone }; });
    caixa.querySelectorAll('[data-id]').forEach(function (c) { if (!nomes[c.dataset.id]) nomes[c.dataset.id] = { nome: c.dataset.rotulo }; });
    function valores() {
      return Array.prototype.slice.call(caixa.querySelectorAll('input[type=hidden]')).map(function (i) { return Number(i.value); });
    }
    var iniciais = valores();
    function definir(ids, avisar) {
      var excl = (campo._seletor && campo._seletor.excluir) || [];
      travados.forEach(function (t) { if (ids.indexOf(t) < 0 && excl.indexOf(t) < 0) ids = ids.concat(t); });
      caixa.innerHTML = '';
      ids.forEach(function (id) {
        var info = nomes[id] || { nome: '#' + id };
        var chip = el('span', 'chip chip-seletor');
        chip.dataset.id = id;
        chip.dataset.rotulo = info.nome;
        if (info.icone) chip.appendChild(icone(info.icone));
        chip.appendChild(el('span', '', info.nome));
        if (travados.indexOf(id) >= 0) {
          chip.title = campo.dataset.motivoTravado || '';
          var trava = icone('lock');
          trava.classList.add('chip-trava');
          chip.appendChild(trava);
        } else if (multiplo || !obrigatorio) {
          var tirar = el('button', 'chip-tirar');
          tirar.type = 'button';
          tirar.dataset.tirar = id;
          tirar.title = 'Tirar';
          tirar.setAttribute('aria-label', 'Tirar ' + info.nome);
          tirar.appendChild(icone('close'));
          chip.appendChild(tirar);
        }
        var h = el('input');
        h.type = 'hidden';
        h.name = nome;
        h.value = id;
        chip.appendChild(h);
        caixa.appendChild(chip);
      });
      if (!ids.length) caixa.appendChild(el('span', 'campo-seletor-vazio', vazioTexto));
      if (validacao) {
        validacao.value = ids.join(',');
        validacao.setCustomValidity(obrigatorio && !ids.length ? (campo.dataset.mensagem || 'Escolha um item.') : '');
      }
      if (avisar !== false) campo.dispatchEvent(new CustomEvent('seletor:mudou', { bubbles: true }));
    }
    campo._seletor = { valores: valores, definir: definir, excluir: [] };
    campo.querySelector('[data-abrir-seletor]').addEventListener('click', function () {
      window.abrirSeletor({
        titulo: campo.dataset.titulo, fonte: campo.dataset.fonte, multiplo: multiplo,
        selecionados: valores(), excluir: campo._seletor.excluir,
        aoConfirmar: function (ids) { definir(multiplo ? ids : ids.slice(0, 1)); },
      });
    });
    caixa.addEventListener('click', function (e) {
      var b = e.target.closest('[data-tirar]');
      if (!b) return;
      var id = Number(b.dataset.tirar);
      definir(valores().filter(function (v) { return v !== id; }));
      campo.querySelector('[data-abrir-seletor]').focus();
    });
    var form = campo.closest('form');
    if (form) form.addEventListener('reset', function () { setTimeout(function () { definir(iniciais); }, 0); });
    definir(iniciais, false);
  }
  document.querySelectorAll('[data-campo-seletor]').forEach(iniciarCampo);
})();
