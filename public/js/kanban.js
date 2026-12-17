// Kanban individual (só as demandas do responsável logado): arrastar e soltar SÓ dentro da mesma coluna (a coluna depende do status),
// ordenação por coluna no menu de 3 pontinhos, busca rápida e resumo ao clicar.
// A ordenação de cada coluna e a busca ficam guardadas no servidor (preferência do usuário): continuam valendo
// em qualquer navegador até a pessoa mudar.
(function () {
  var quadro = document.getElementById('kanban');
  if (!quadro) return;
  var csrf = quadro.dataset.csrf;
  var dados = {};
  try { dados = JSON.parse(document.getElementById('kanban-dados').textContent); } catch (e) { /* sem dados */ }

  var NOMES_ORDEM = {
    prioridade: 'Ordenado por prioridade.',
    prazo: 'Ordenado por prazo.',
    recentes: 'Ordenado pelas mais recentes.',
  };

  // Guarda uma preferência no servidor (falha silenciosa: a tela continua funcionando)
  function guardarPreferencia(campos) {
    var corpo = new URLSearchParams(campos);
    corpo.set('_csrf', csrf);
    return fetch('/painel/kanban/preferencias', { method: 'POST', credentials: 'same-origin', headers: { 'x-csrf-token': csrf }, body: corpo })
      .catch(function () { /* sem conexão: vale nesta tela até recarregar */ });
  }
  var ordens = {};
  quadro.querySelectorAll('.kanban-coluna').forEach(function (s) {
    var salva = s.dataset.ordemSalva;
    // Migração: quem já tinha escolhido no navegador (versões antigas) leva a escolha para o servidor
    if (!salva) {
      try { salva = localStorage.getItem('kanban-ordem-' + s.dataset.coluna) || ''; } catch (e) { salva = ''; }
      if (salva && salva !== 'manual') guardarPreferencia({ coluna: s.dataset.coluna, ordem: salva });
    }
    try { localStorage.removeItem('kanban-ordem-' + s.dataset.coluna); } catch (e) { /* */ }
    ordens[s.dataset.coluna] = salva || 'manual';
  });
  function lerOrdem(coluna) { return ordens[coluna] || 'manual'; }
  function gravarOrdem(coluna, modo) {
    ordens[coluna] = modo;
    guardarPreferencia({ coluna: coluna, ordem: modo });
  }

  // ---------- Ordenação ----------
  function comparador(modo) {
    if (modo === 'prioridade') return function (a, b) { return (b.dataset.peso - a.dataset.peso) || a.dataset.prazo.localeCompare(b.dataset.prazo); };
    if (modo === 'prazo') return function (a, b) { return a.dataset.prazo.localeCompare(b.dataset.prazo) || (b.dataset.peso - a.dataset.peso); };
    if (modo === 'recentes') return function (a, b) { return b.dataset.criada.localeCompare(a.dataset.criada); };
    return function (a, b) { return a.dataset.posOriginal - b.dataset.posOriginal; };
  }

  function aplicarOrdem(secao, modo) {
    var lista = secao.querySelector('.kanban-lista');
    var cards = Array.prototype.slice.call(lista.children);
    cards.sort(comparador(modo)).forEach(function (c) { lista.appendChild(c); });
    var manual = modo === 'manual';
    cards.forEach(function (c) { c.draggable = manual; });
    secao.classList.toggle('ordem-automatica', !manual);
    var aviso = secao.querySelector('.kanban-modo');
    aviso.hidden = manual;
    aviso.textContent = manual ? '' : NOMES_ORDEM[modo] + ' Para arrastar, volte para "Minha ordem".';
    secao.querySelectorAll('[data-ordem]').forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.ordem === modo)); });
  }

  var secoes = quadro.querySelectorAll('.kanban-coluna');
  secoes.forEach(function (secao) {
    secao.querySelectorAll('.kcard').forEach(function (c, i) { c.dataset.posOriginal = i; });
    aplicarOrdem(secao, lerOrdem(secao.dataset.coluna));
    secao.querySelectorAll('[data-ordem]').forEach(function (b) {
      b.addEventListener('click', function () {
        gravarOrdem(secao.dataset.coluna, b.dataset.ordem);
        aplicarOrdem(secao, b.dataset.ordem);
        var menu = b.closest('details'); if (menu) menu.open = false;
      });
    });
  });

  // Menu do card: a lista é posicionada em "fixed" ao abrir, para não ser cortada pela coluna com rolagem
  quadro.addEventListener('toggle', function (e) {
    var menu = e.target;
    if (!menu.classList || !menu.classList.contains('kcard-menu') || !menu.open) return;
    var lista = menu.querySelector('.menu-pontos-lista');
    var r = menu.querySelector('summary').getBoundingClientRect();
    lista.style.position = 'fixed';
    lista.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
    lista.style.left = 'auto';
    var altura = lista.offsetHeight;
    var abaixo = r.bottom + 4;
    lista.style.top = (abaixo + altura > window.innerHeight - 8 ? Math.max(8, r.top - altura - 4) : abaixo) + 'px';
  }, true);

  // Fecha os menus de 3 pontinhos ao clicar fora
  document.addEventListener('click', function (e) {
    quadro.querySelectorAll('details.menu-pontos[open]').forEach(function (d) { if (!d.contains(e.target)) d.open = false; });
  });

  // ---------- Salvar a ordem da coluna ----------
  function salvar(lista) {
    var ids = Array.prototype.map.call(lista.children, function (c) { return c.dataset.id; });
    ids.forEach(function (id, i) { lista.children[i].dataset.posOriginal = i; });
    var corpo = new URLSearchParams({ _csrf: csrf, ids: ids.join(',') });
    lista.classList.add('salvando');
    fetch('/painel/kanban/ordem', { method: 'POST', credentials: 'same-origin', headers: { 'x-csrf-token': csrf }, body: corpo })
      .then(function (r) { if (!r.ok) throw new Error(); })
      .catch(function () { var m = 'Não foi possível salvar a nova ordem. Recarregue a página e tente de novo.'; if (window.mostrarAviso) window.mostrarAviso(m, 'erro'); else window.alert(m); })
      .finally(function () { lista.classList.remove('salvando'); });
  }

  // ---------- Menu do card: levar ao topo / para o último da coluna ----------
  // Se a coluna está ordenada automaticamente, muda para "Minha ordem" antes (senão a posição não teria efeito).
  function moverCard(card, destino) {
    var secao = card.closest('.kanban-coluna');
    var lista = card.parentElement;
    if (lerOrdem(secao.dataset.coluna) !== 'manual') {
      gravarOrdem(secao.dataset.coluna, 'manual');
      aplicarOrdem(secao, 'manual');
    }
    if (destino === 'topo') lista.insertBefore(card, lista.firstElementChild);
    else lista.appendChild(card);
    var menu = card.querySelector('details'); if (menu) menu.open = false;
    salvar(lista);
    card.focus();
  }

  // ---------- Arrastar e soltar (só na mesma lista) ----------
  var arrastando = null;
  var listaOrigem = null;

  quadro.addEventListener('dragstart', function (e) {
    var card = e.target.closest && e.target.closest('.kcard');
    if (!card || !card.draggable) return;
    arrastando = card;
    listaOrigem = card.parentElement;
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', card.dataset.id); } catch (err) { /* IE */ }
    setTimeout(function () { card.classList.add('arrastando'); }, 0);
    quadro.querySelectorAll('.kanban-lista').forEach(function (l) { if (l !== listaOrigem) l.classList.add('bloqueada'); });
  });

  quadro.addEventListener('dragover', function (e) {
    if (!arrastando) return;
    var lista = e.target.closest && e.target.closest('.kanban-lista');
    if (lista !== listaOrigem) { e.dataTransfer.dropEffect = 'none'; return; } // outra coluna: não deixa soltar
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    var depois = null;
    var cards = lista.querySelectorAll('.kcard:not(.arrastando)');
    for (var i = 0; i < cards.length; i++) {
      var r = cards[i].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) { depois = cards[i]; break; }
    }
    if (depois) lista.insertBefore(arrastando, depois); else lista.appendChild(arrastando);
  });

  quadro.addEventListener('drop', function (e) {
    if (arrastando && e.target.closest && e.target.closest('.kanban-lista') === listaOrigem) e.preventDefault();
  });

  quadro.addEventListener('dragend', function () {
    if (!arrastando) return;
    var mudou = Array.prototype.some.call(listaOrigem.children, function (c, i) { return Number(c.dataset.posOriginal) !== i; });
    arrastando.classList.remove('arrastando');
    quadro.querySelectorAll('.kanban-lista.bloqueada').forEach(function (l) { l.classList.remove('bloqueada'); });
    if (mudou) salvar(listaOrigem);
    arrastando = null;
    listaOrigem = null;
  });

  // ---------- Teclado: Alt + ↑/↓ move o card; Enter abre o resumo ----------
  quadro.addEventListener('keydown', function (e) {
    var card = e.target.closest && e.target.closest('.kcard');
    if (!card || e.target !== card) return; // teclas dentro do menu do card não contam
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(card.dataset.id); return; }
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || !card.draggable) return;
    e.preventDefault();
    var lista = card.parentElement;
    if (e.key === 'ArrowUp' && card.previousElementSibling) lista.insertBefore(card, card.previousElementSibling);
    else if (e.key === 'ArrowDown' && card.nextElementSibling) lista.insertBefore(card.nextElementSibling, card);
    else return;
    card.focus();
    salvar(lista);
  });

  // ---------- Busca rápida ----------
  var busca = document.getElementById('kanban-busca');
  if (busca) {
    var esperaBusca = null;
    var filtrar = function () {
      var termo = busca.value.trim().toLowerCase();
      secoes.forEach(function (secao) {
        var visiveis = 0;
        secao.querySelectorAll('.kcard').forEach(function (c) {
          var ok = !termo || c.dataset.busca.indexOf(termo) !== -1;
          c.hidden = !ok;
          if (ok) visiveis++;
        });
        secao.querySelector('[data-contador]').textContent = visiveis;
        secao.querySelector('.kanban-vazio').hidden = visiveis > 0;
      });
    };
    busca.addEventListener('input', function () {
      filtrar();
      // Guarda a busca (preferência) um instante depois de parar de digitar
      clearTimeout(esperaBusca);
      esperaBusca = setTimeout(function () { guardarPreferencia({ busca: busca.value.trim() }); }, 600);
    });
    if (busca.value) filtrar(); // busca guardada: já abre filtrado
  }

  // ---------- Resumo (gaveta lateral) ----------
  var gaveta = document.getElementById('gaveta');
  function poe(id, valor) { document.getElementById(id).textContent = valor || ''; }
  function abrir(id) {
    var d = dados[id];
    if (!d || !gaveta) return;
    poe('gaveta-num', '#' + d.id);
    poe('gaveta-status', d.status);
    poe('gaveta-titulo', d.titulo);
    var prio = document.getElementById('gaveta-prio');
    prio.className = 'prio ' + d.prioridadeClasse;
    prio.textContent = d.prioridade;
    poe('gaveta-prazo', d.prazo);
    var sit = document.getElementById('gaveta-prazo-sit');
    sit.className = 'prazo-tag ' + d.prazoClasse;
    sit.textContent = d.prazoSituacao;
    poe('gaveta-equipe', d.equipe);
    document.getElementById('gaveta-equipe').hidden = document.getElementById('gaveta-equipe-rot').hidden = !d.equipe;
    poe('gaveta-resp', d.responsavel);
    poe('gaveta-solic', d.solicitante);
    poe('gaveta-cat', d.categoria);
    poe('gaveta-criada', d.criada);
    poe('gaveta-concluida', d.concluida);
    document.getElementById('gaveta-concluida').hidden = document.getElementById('gaveta-concluida-rot').hidden = !d.concluida;
    poe('gaveta-protocolo', d.protocolo ? 'Protocolo ' + d.protocolo : '');
    document.getElementById('gaveta-protocolo').hidden = document.getElementById('gaveta-protocolo-rot').hidden = !d.protocolo;
    poe('gaveta-desc', d.descricao);
    document.getElementById('gaveta-link').href = '/demandas/' + d.id;
    if (typeof gaveta.showModal === 'function') gaveta.showModal(); else gaveta.setAttribute('open', '');
  }
  quadro.addEventListener('click', function (e) {
    var mover = e.target.closest && e.target.closest('[data-mover]');
    if (mover) { moverCard(mover.closest('.kcard'), mover.dataset.mover); return; }
    if (e.target.closest && e.target.closest('.kcard-menu')) return; // abrir o menu não abre o resumo
    var card = e.target.closest && e.target.closest('.kcard');
    if (card) abrir(card.dataset.id);
  });
  if (gaveta) {
    document.getElementById('gaveta-fechar').addEventListener('click', function () { gaveta.close(); });
    // Clique fora do painel (no fundo escurecido) fecha
    gaveta.addEventListener('click', function (e) { if (e.target === gaveta) gaveta.close(); });
  }
})();
