// Checklist da demanda: adicionar, marcar, editar e excluir sem recarregar a página (o que está sendo digitado fica).
// Cada ação vai para POST /demandas/:id/checklist/:acao, que devolve a lista atualizada.
(function () {
  var raiz = document.getElementById('checklist');
  if (!raiz) return;
  var itens = JSON.parse(raiz.querySelector('[data-check-dados]').textContent);
  var muda = raiz.dataset.muda === '1';
  var ul = raiz.querySelector('[data-check-itens]');
  var novo = raiz.querySelector('[data-check-novo]');
  var ocupado = false;

  function criar(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  function botao(icone, rotulo, acao, item) {
    var b = criar('button', 'icone-botao escuro');
    b.type = 'button';
    b.title = rotulo;
    b.setAttribute('aria-label', rotulo + ' o item: ' + item.texto);
    b.appendChild(criar('span', 'material-symbols-outlined', icone));
    b.addEventListener('click', acao);
    return b;
  }
  function desenhar() {
    var feitos = itens.filter(function (i) { return i.feito; }).length;
    var pct = itens.length ? Math.round(feitos / itens.length * 100) : 0;
    raiz.querySelector('[data-check-contagem]').textContent = itens.length ? '(' + feitos + ' de ' + itens.length + ')' : '';
    var prog = raiz.querySelector('[data-check-progresso]');
    prog.setAttribute('aria-valuenow', pct);
    prog.querySelector('span').textContent = pct + '%';
    var barra = prog.querySelector('.org-barra > div');
    barra.style.transform = 'scaleX(' + pct / 100 + ')';
    barra.className = pct === 100 ? 'completa' : '';
    // Aviso no modal de andamento: quantos itens ainda estão abertos (não impede concluir)
    var dica = document.querySelector('[data-check-abertos]');
    if (dica) {
      var faltam = itens.length - feitos;
      dica.hidden = !faltam;
      dica.querySelector('span:last-child').textContent = 'Checklist: ' + faltam + (faltam > 1 ? ' itens em aberto.' : ' item em aberto.');
    }
    ul.textContent = '';
    itens.forEach(function (i) {
      var li = criar('li');
      li.dataset.item = i.id;
      var rot = criar('label', 'check');
      var c = criar('input');
      c.type = 'checkbox';
      c.checked = i.feito;
      c.disabled = !muda;
      c.addEventListener('change', function () { enviar('marcar', { item: i.id, feito: c.checked ? '1' : '0' }, i.id); });
      rot.appendChild(c);
      var t = criar('span', i.feito ? 'feito' : '', i.texto);
      if (i.feito && i.feito_por_nome) t.title = 'Concluído por ' + i.feito_por_nome;
      rot.appendChild(t);
      li.appendChild(rot);
      if (muda) {
        li.appendChild(botao('edit', 'Editar', function () { editar(li, i); }, i));
        li.appendChild(botao('delete', 'Excluir', function () { enviar('excluir', { item: i.id }); }, i));
      }
      ul.appendChild(li);
    });
  }
  function editar(li, i) {
    li.textContent = '';
    var inp = criar('input', 'org-check-edit');
    inp.value = i.texto;
    inp.maxLength = novo.elements.texto.maxLength;
    inp.setAttribute('aria-label', 'Texto do item');
    var b = criar('button', 'botao pequeno', 'Salvar');
    b.type = 'button';
    var salvar = function () {
      var v = inp.value.trim();
      if (v && v !== i.texto) enviar('editar', { item: i.id, texto: v }, i.id); else desenhar();
    };
    b.addEventListener('click', salvar);
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); salvar(); }
      if (e.key === 'Escape') { e.preventDefault(); desenhar(); }
    });
    li.appendChild(inp);
    li.appendChild(b);
    inp.focus();
  }
  // focar: item que recebe o foco de volta (a lista é redesenhada)
  function enviar(acao, dados, focar) {
    if (ocupado) { desenhar(); return Promise.resolve(false); }
    ocupado = true;
    raiz.classList.add('salvando');
    return fetch('/demandas/' + raiz.dataset.demanda + '/checklist/' + acao, {
      method: 'POST', credentials: 'same-origin', body: new URLSearchParams(dados), headers: { 'x-csrf-token': raiz.dataset.csrf, Accept: 'application/json' },
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || !d.itens) throw new Error(d.erro || 'Não foi possível salvar a checklist. Recarregue a página e tente de novo.');
        itens = d.itens;
        return true;
      });
    }).catch(function (e) {
      if (window.mostrarAviso) window.mostrarAviso(e.name === 'TypeError' ? 'Sem conexão com o servidor. A checklist não foi salva.' : e.message, 'erro');
      return false;
    }).then(function (ok) {
      ocupado = false;
      raiz.classList.remove('salvando');
      desenhar();
      var alvo = focar && ul.querySelector('[data-item="' + focar + '"] input');
      if (alvo) alvo.focus();
      return ok;
    });
  }
  if (novo) {
    novo.addEventListener('submit', function (e) {
      e.preventDefault();
      e.stopPropagation(); // sem a barra de carregamento da página: nada recarrega
      var campo = novo.elements.texto;
      if (!campo.value.trim() || ocupado) return;
      enviar('criar', { texto: campo.value }).then(function (ok) { if (ok) campo.value = ''; campo.focus(); });
    });
  }
  document.querySelectorAll('[data-abrir-checklist]').forEach(function (b) {
    b.addEventListener('click', function () {
      raiz.hidden = false;
      raiz.scrollIntoView({ block: 'nearest' });
      if (novo) novo.elements.texto.focus();
    });
  });
  desenhar();
})();
