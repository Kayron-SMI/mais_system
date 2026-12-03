// Campo de imagens: prévia de cada imagem (uma abaixo da outra) com descrição própria,
// remoção individual e colagem de prints (Ctrl+V) no texto do formulário.
(function () {
  Array.prototype.forEach.call(document.querySelectorAll('.campo-imagens'), function (campo) {
    var input = campo.querySelector('input[type=file]');
    var previas = campo.querySelector('.previas');
    var form = campo.closest('form');
    var max = Number(campo.dataset.max) || 10;
    var itens = []; // { arquivo, legenda, url }

    function sincronizarInput() {
      var dt = new DataTransfer();
      itens.forEach(function (i) { dt.items.add(i.arquivo); });
      input.files = dt.files;
    }

    function desenhar() {
      previas.innerHTML = '';
      itens.forEach(function (item, idx) {
        var bloco = document.createElement('div');
        bloco.className = 'previa-img';
        var img = document.createElement('img');
        img.src = item.url;
        img.alt = item.arquivo.name;
        var lado = document.createElement('div');
        lado.className = 'previa-campos';
        var nome = document.createElement('small');
        nome.textContent = item.arquivo.name + ' · ' + Math.ceil(item.arquivo.size / 1024) + ' KB';
        var legenda = document.createElement('input');
        legenda.type = 'text';
        legenda.name = 'legenda_' + idx;
        legenda.maxLength = 500;
        legenda.placeholder = 'Descrição desta imagem (opcional)';
        legenda.value = item.legenda;
        legenda.addEventListener('input', function () { item.legenda = legenda.value; });
        var remover = document.createElement('button');
        remover.type = 'button';
        remover.className = 'botao-texto perigo';
        remover.innerHTML = '<span class="material-symbols-outlined">delete</span>Remover';
        remover.addEventListener('click', function () {
          URL.revokeObjectURL(item.url);
          itens.splice(idx, 1);
          sincronizarInput();
          desenhar();
        });
        lado.appendChild(nome);
        lado.appendChild(legenda);
        lado.appendChild(remover);
        bloco.appendChild(img);
        bloco.appendChild(lado);
        previas.appendChild(bloco);
      });
    }

    function adicionar(arquivos) {
      var aceitos = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
      Array.prototype.forEach.call(arquivos, function (f) {
        if (aceitos.indexOf(f.type) === -1) { alert('"' + f.name + '" não é uma imagem aceita (JPG, PNG, GIF ou WEBP).'); return; }
        if (itens.length >= max) { alert('Envie no máximo ' + max + ' imagens por vez.'); return; }
        itens.push({ arquivo: f, legenda: '', url: URL.createObjectURL(f) });
      });
      sincronizarInput();
      desenhar();
    }

    input.addEventListener('change', function () {
      var novos = Array.prototype.slice.call(input.files);
      // o input foi substituído pela seleção nova: junta com o que já estava escolhido
      var antigos = itens.map(function (i) { return i.arquivo; });
      itens.forEach(function (i) { URL.revokeObjectURL(i.url); });
      var legendas = itens.map(function (i) { return i.legenda; });
      itens = [];
      antigos.forEach(function (f, k) { itens.push({ arquivo: f, legenda: legendas[k], url: URL.createObjectURL(f) }); });
      adicionar(novos.filter(function (f) { return antigos.indexOf(f) === -1; }));
    });

    // Colar print (Ctrl+V) no texto do formulário
    var texto = form && form.querySelector('textarea[name=texto], textarea[name=descricao]');
    if (texto) {
      texto.addEventListener('paste', function (e) {
        var arquivos = [];
        Array.prototype.forEach.call((e.clipboardData && e.clipboardData.items) || [], function (it) {
          if (it.kind === 'file' && it.type.indexOf('image/') === 0) {
            var f = it.getAsFile();
            var ext = it.type.split('/')[1].replace('jpeg', 'jpg');
            arquivos.push(new File([f], 'print-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.' + ext, { type: it.type }));
          }
        });
        if (arquivos.length) { e.preventDefault(); adicionar(arquivos); }
      });
    }

    // Evita envio duplo e mostra que está enviando
    if (form) {
      form.addEventListener('submit', function (e) {
        if (e.defaultPrevented) return; // envio interrompido (ex.: pergunta de integração à Voalle)
        var botao = form.querySelector('button.botao:not([type=button])');
        if (botao) { botao.disabled = true; botao.dataset.texto = botao.textContent; botao.lastChild.textContent = itens.length ? 'Enviando imagens...' : 'Enviando...'; }
      });
    }
  });
})();
