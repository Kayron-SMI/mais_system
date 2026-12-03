// Dica (tooltip) dos gráficos: lê data-tip = "Título|classe:texto|classe:texto" das faixas e barras.
// Nos gráficos de período, mostra também a linha guia vertical no período apontado.
(function () {
  var dica = document.getElementById('tooltip-grafico');
  if (!dica) return;

  function montar(texto) {
    var partes = String(texto).split('|');
    dica.textContent = '';
    var t = document.createElement('strong');
    t.textContent = partes.shift();
    dica.appendChild(t);
    partes.forEach(function (p) {
      var i = p.indexOf(':');
      var linha = document.createElement('span');
      var chave = document.createElement('i');
      chave.className = 'chave ' + p.slice(0, i);
      linha.appendChild(chave);
      linha.appendChild(document.createTextNode(p.slice(i + 1)));
      dica.appendChild(linha);
    });
  }

  function posicionar(x, y) {
    var w = dica.offsetWidth;
    var h = dica.offsetHeight;
    var left = x + 14;
    if (left + w > window.innerWidth - 8) left = x - w - 14;
    var top = Math.max(8, Math.min(y - h / 2, window.innerHeight - h - 8));
    dica.style.left = left + 'px';
    dica.style.top = top + 'px';
  }

  function guia(alvo, mostrar) {
    var svg = alvo.ownerSVGElement;
    if (!svg) return;
    var linha = svg.querySelector('.guia');
    if (!linha) return;
    if (mostrar) {
      linha.setAttribute('x1', alvo.dataset.x);
      linha.setAttribute('x2', alvo.dataset.x);
      linha.removeAttribute('hidden');
    } else linha.setAttribute('hidden', '');
  }

  var atual = null;
  document.addEventListener('pointermove', function (e) {
    var alvo = e.target.closest ? e.target.closest('[data-tip]') : null;
    if (alvo !== atual) {
      if (atual) { guia(atual, false); atual.classList.remove('apontado'); }
      atual = alvo;
      if (!alvo) { dica.hidden = true; return; }
      montar(alvo.getAttribute('data-tip'));
      dica.hidden = false;
      guia(alvo, true);
      alvo.classList.add('apontado');
    }
    if (atual) posicionar(e.clientX, e.clientY);
  });
  document.addEventListener('scroll', function () { dica.hidden = true; }, { passive: true });
})();
