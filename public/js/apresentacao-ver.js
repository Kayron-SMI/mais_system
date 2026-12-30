// Apresentação na tela: setas, espaço, toque (arrastar para o lado), clique nas laterais, F para tela cheia.
// O endereço guarda o slide (#5), para recarregar ou mandar o link num ponto certo.
(function () {
  var palco = document.getElementById('ver-palco');
  if (!palco) return;
  var slides = Array.prototype.slice.call(palco.children);
  var barra = document.getElementById('ver-barra');
  var conta = document.getElementById('ver-conta');
  var andamento = document.getElementById('ver-andamento');
  var cheia = document.getElementById('ver-cheia');
  var atual = -1;

  function ir(n, semHistorico) {
    n = Math.max(0, Math.min(slides.length - 1, n));
    if (n === atual) return;
    if (slides[atual]) { slides[atual].hidden = true; slides[atual].classList.remove('ativo'); }
    slides[n].classList.toggle('volta', n < atual);
    atual = n;
    slides[n].hidden = false;
    slides[n].classList.add('ativo');
    conta.textContent = (n + 1) + ' / ' + slides.length;
    andamento.style.transform = 'scaleX(' + (n + 1) / slides.length + ')';
    barra.querySelector('[data-ir="-1"]').disabled = n === 0;
    barra.querySelector('[data-ir="1"]').disabled = n === slides.length - 1;
    if (!semHistorico) history.replaceState(null, '', '#' + (n + 1));
  }
  var doEndereco = function () { return (parseInt(location.hash.slice(1), 10) || 1) - 1; };

  function alternarCheia() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
  }
  if (!document.documentElement.requestFullscreen) cheia.hidden = true; // iPhone
  document.addEventListener('fullscreenchange', function () {
    var sim = !!document.fullscreenElement;
    cheia.firstElementChild.textContent = sim ? 'fullscreen_exit' : 'fullscreen';
    cheia.title = sim ? 'Sair da tela cheia (F)' : 'Tela cheia (F)';
    cheia.setAttribute('aria-label', cheia.title);
  });

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var noBotao = e.target.closest && e.target.closest('button, a');
    var k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || ((k === ' ' || k === 'Enter') && !noBotao)) ir(atual + 1);
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace') ir(atual - 1);
    else if (k === 'Home') ir(0);
    else if (k === 'End') ir(slides.length - 1);
    else if (k === 'f' || k === 'F') alternarCheia();
    else return;
    e.preventDefault();
    mostrarBarra();
  });
  barra.addEventListener('click', function (e) { var b = e.target.closest('[data-ir]'); if (b) ir(atual + Number(b.dataset.ir)); });
  cheia.addEventListener('click', alternarCheia);

  // Toque: arrastar para o lado. Clique: metade direita avança, o quarto da esquerda volta
  var inicio = null;
  var arrastou = false;
  palco.addEventListener('pointerdown', function (e) { inicio = e.isPrimary ? { x: e.clientX, y: e.clientY } : null; arrastou = false; });
  palco.addEventListener('pointerup', function (e) {
    if (!inicio || e.pointerType === 'mouse') return;
    var dx = e.clientX - inicio.x;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - inicio.y)) { arrastou = true; ir(atual + (dx < 0 ? 1 : -1)); }
  });
  palco.addEventListener('click', function (e) {
    if (arrastou || String(window.getSelection())) return;
    var p = e.clientX / window.innerWidth;
    if (p < 0.25) ir(atual - 1); else if (p > 0.5) ir(atual + 1);
    mostrarBarra();
  });

  // A barra some depois de um tempo parado (volta ao mexer o mouse, tocar ou usar o teclado)
  var timer = null;
  function mostrarBarra() {
    document.body.classList.remove('quieto');
    clearTimeout(timer);
    timer = setTimeout(function () { if (!barra.contains(document.activeElement) && !barra.matches(':hover')) document.body.classList.add('quieto'); }, 2500);
  }
  document.addEventListener('pointermove', mostrarBarra);
  barra.addEventListener('focusin', mostrarBarra);

  window.addEventListener('hashchange', function () { ir(doEndereco(), true); });
  ir(doEndereco(), true);
  mostrarBarra();
})();
