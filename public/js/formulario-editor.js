// Editor de formulário (estilo Google Formulários): banner, título, perguntas de vários tipos, arrastar para
// reordenar (alça ou setas), duplicar, excluir e salvamento automático em /formularios/:id/salvar.
(function () {
  var raiz = document.querySelector('[data-editor-raiz]');
  var fonte = document.getElementById('dados-formulario');
  if (!raiz || !fonte) return;
  var D = JSON.parse(fonte.textContent);
  var TIPOS = D.tipos;
  var csrf = (document.querySelector('[data-editor-formulario] input[name="_csrf"]') || {}).value;
  var statusEl = document.querySelector('[data-status]');
  var estado = { titulo: D.titulo, descricao: D.descricao, campos: D.campos, bannerId: D.bannerId };
  var ativo = 0; // índice da pergunta em edição

  // ---------- utilidades ----------
  function el(tag, attrs, filhos) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'texto') e.textContent = attrs[k];
      else if (k === 'classe') e.className = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] === true) e.setAttribute(k, '');
      else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k]);
    });
    (filhos || []).forEach(function (f) { if (f) e.appendChild(typeof f === 'string' ? document.createTextNode(f) : f); });
    return e;
  }
  function icone(nome) { return el('span', { classe: 'material-symbols-outlined', 'aria-hidden': 'true', texto: nome }); }
  function botaoIcone(nome, rotulo, acao, extra) {
    return el('button', Object.assign({ type: 'button', classe: 'icone-botao escuro', title: rotulo, 'aria-label': rotulo, onclick: acao }, extra || {}), [icone(nome)]);
  }
  function novoId() {
    var b = new Uint8Array(5);
    (window.crypto || window.msCrypto).getRandomValues(b);
    return 'c' + Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }
  function urlImagem(id) { return '/f/' + D.token + '/img/' + id; }

  // ---------- salvamento automático ----------
  var timer = null;
  var pendente = false;
  var salvando = false;
  function mostrarStatus(icon, texto, classe) {
    statusEl.className = 'editor-status ' + (classe || '');
    statusEl.textContent = '';
    statusEl.appendChild(icone(icon));
    statusEl.appendChild(document.createTextNode(texto));
  }
  function agendar() {
    pendente = true;
    mostrarStatus('sync', 'Alterações não salvas…', 'pendente');
    clearTimeout(timer);
    timer = setTimeout(salvar, 700);
  }
  function salvar() {
    if (salvando) { clearTimeout(timer); timer = setTimeout(salvar, 400); return; }
    salvando = true;
    pendente = false;
    mostrarStatus('sync', 'Salvando…', 'salvando');
    var corpo = JSON.stringify({ titulo: estado.titulo, descricao: estado.descricao, campos: estado.campos });
    fetch('/formularios/' + D.id + '/salvar', {
      method: 'POST', credentials: 'same-origin', body: corpo,
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf, 'x-resposta': 'json' },
    }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    }).then(function () {
      salvando = false;
      if (!pendente) {
        var h = new Date();
        mostrarStatus('cloud_done', 'Salvo às ' + ('0' + h.getHours()).slice(-2) + ':' + ('0' + h.getMinutes()).slice(-2), 'salvo');
      }
    }).catch(function () {
      salvando = false;
      pendente = true;
      mostrarStatus('cloud_off', 'Não foi possível salvar. Tentando de novo em 5 s…', 'erro');
      clearTimeout(timer);
      timer = setTimeout(salvar, 5000);
    });
  }
  window.addEventListener('beforeunload', function (e) {
    if (pendente || salvando) { e.preventDefault(); e.returnValue = ''; }
  });

  // ---------- envio de imagem ----------
  function enviarImagem(arquivo, banner, pronto, erroEl) {
    if (arquivo.size > D.maxMb * 1024 * 1024) { erroEl.textContent = 'A imagem pode ter no máximo ' + D.maxMb + ' MB.'; erroEl.hidden = false; return; }
    var fd = new FormData();
    fd.append('imagens', arquivo);
    if (banner) fd.append('banner', '1');
    erroEl.hidden = true;
    mostrarStatus('upload', 'Enviando imagem…', 'salvando');
    fetch('/formularios/' + D.id + '/imagem', {
      method: 'POST', credentials: 'same-origin', body: fd, headers: { 'x-csrf-token': csrf, 'x-resposta': 'json' },
    }).then(function (r) { return r.json().catch(function () { return { ok: false, erro: 'Não foi possível enviar a imagem.' }; }); })
      .then(function (j) {
        if (!j.ok) { erroEl.textContent = j.erro || 'Não foi possível enviar a imagem.'; erroEl.hidden = false; mostrarStatus('cloud_done', 'Imagem não enviada', 'erro'); return; }
        mostrarStatus('cloud_done', 'Imagem enviada', 'salvo');
        pronto(j.imagemId);
      })
      .catch(function () { erroEl.textContent = 'Não foi possível enviar a imagem.'; erroEl.hidden = false; });
  }
  function escolherArquivo(aoEscolher) {
    var input = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', hidden: true });
    input.addEventListener('change', function () { if (input.files[0]) aoEscolher(input.files[0]); input.remove(); });
    document.body.appendChild(input);
    input.click();
  }

  // ---------- cabeçalho: banner, título e descrição ----------
  function montarCabecalho() {
    var erro = el('p', { classe: 'aviso erro', role: 'alert', hidden: true });
    var area = el('div', { classe: 'editor-banner-area' });
    function desenharBanner() {
      area.textContent = '';
      if (estado.bannerId) {
        area.appendChild(el('img', { src: urlImagem(estado.bannerId), alt: 'Banner do formulário', classe: 'form-banner' }));
      }
      area.appendChild(el('div', { classe: 'editor-banner-acoes' }, [
        el('button', { type: 'button', classe: 'botao-texto', onclick: function () {
          escolherArquivo(function (arq) {
            enviarImagem(arq, true, function (id) { estado.bannerId = id; desenharBanner(); }, erro);
          });
        } }, [icone('add_photo_alternate'), estado.bannerId ? 'Trocar banner' : 'Adicionar banner']),
        estado.bannerId ? el('button', { type: 'button', classe: 'botao-texto', onclick: function () {
          fetch('/formularios/' + D.id + '/banner/remover', { method: 'POST', credentials: 'same-origin', headers: { 'x-csrf-token': csrf, 'x-resposta': 'json' } })
            .then(function () { estado.bannerId = null; desenharBanner(); });
        } }, [icone('hide_image'), 'Remover banner']) : null,
        el('span', { classe: 'dica', texto: 'Imagem larga, ex.: 1600 × 400 px (JPG, PNG, GIF ou WEBP, até ' + D.maxMb + ' MB).' }),
      ]));
    }
    desenharBanner();
    var titulo = el('input', { classe: 'editor-titulo-form', value: estado.titulo, maxlength: D.limites.titulo, 'aria-label': 'Título do formulário', placeholder: 'Título do formulário' });
    titulo.addEventListener('input', function () {
      estado.titulo = titulo.value;
      var cab = document.querySelector('[data-titulo-cabecalho]');
      if (cab) cab.textContent = titulo.value || 'Formulário sem título';
      agendar();
    });
    var desc = el('textarea', { rows: 2, maxlength: D.limites.descricao, 'aria-label': 'Descrição do formulário', placeholder: 'Descrição do formulário (opcional)' });
    desc.value = estado.descricao;
    desc.addEventListener('input', function () { estado.descricao = desc.value; agendar(); });
    return el('section', { classe: 'cartao editor-topo' }, [area, erro, titulo, desc]);
  }

  // ---------- perguntas ----------
  var lista = el('div', { classe: 'editor-campos' });

  function novoCampo(tipo) {
    var c = { id: novoId(), tipo: tipo, titulo: '', descricao: '' };
    if (TIPOS[tipo].resposta) c.obrigatorio = false;
    if (TIPOS[tipo].opcoes) c.opcoes = ['Opção 1'];
    if (tipo === 'escala') { c.min = 1; c.max = 5; c.rotuloMin = ''; c.rotuloMax = ''; }
    if (tipo === 'nota') c.rotulos = TIPOS.nota.valores.slice();
    if (tipo === 'imagem') c.imagemId = null;
    return c;
  }

  function trocarTipo(c, tipo) {
    var n = novoCampo(tipo);
    n.id = c.id;
    n.titulo = c.titulo;
    n.descricao = c.descricao;
    if (TIPOS[tipo].resposta && c.obrigatorio) n.obrigatorio = true;
    if (TIPOS[tipo].opcoes && c.opcoes) n.opcoes = c.opcoes.slice();
    return n;
  }

  function mover(de, para, focarAlca) {
    if (para < 0 || para >= estado.campos.length || de === para) return;
    var item = estado.campos.splice(de, 1)[0];
    estado.campos.splice(para, 0, item);
    ativo = para;
    desenhar(focarAlca ? { alca: para } : null);
    agendar();
  }

  function adicionar(tipo) {
    var pos = estado.campos.length ? Math.min(ativo + 1, estado.campos.length) : 0;
    estado.campos.splice(pos, 0, novoCampo(tipo));
    ativo = pos;
    desenhar({ titulo: pos });
    agendar();
  }

  function corpoOpcoes(c, i) {
    var caixa = el('div', { classe: 'editor-opcoes' });
    var marcador = c.tipo === 'caixas' ? 'check_box_outline_blank' : c.tipo === 'multipla' ? 'radio_button_unchecked' : null;
    c.opcoes.forEach(function (o, j) {
      var input = el('input', { value: o, maxlength: D.limites.opcao, 'aria-label': 'Opção ' + (j + 1), placeholder: 'Opção ' + (j + 1) });
      input.addEventListener('input', function () { c.opcoes[j] = input.value; agendar(); });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); c.opcoes.splice(j + 1, 0, 'Opção ' + (c.opcoes.length + 1)); desenhar({ opcao: [i, j + 1] }); agendar(); }
      });
      caixa.appendChild(el('div', { classe: 'editor-opcao' }, [
        marcador ? icone(marcador) : el('span', { classe: 'editor-opcao-num', texto: (j + 1) + '.' }),
        input,
        c.opcoes.length > 1 ? botaoIcone('close', 'Remover a opção ' + (j + 1), function () { c.opcoes.splice(j, 1); desenhar({ opcao: [i, Math.max(0, j - 1)] }); agendar(); }) : null,
      ]));
    });
    if (c.opcoes.length < D.limites.opcoes) {
      caixa.appendChild(el('button', { type: 'button', classe: 'botao-texto', onclick: function () {
        c.opcoes.push('Opção ' + (c.opcoes.length + 1));
        desenhar({ opcao: [i, c.opcoes.length - 1] });
        agendar();
      } }, [icone('add'), 'Adicionar opção']));
    }
    return caixa;
  }

  function corpoEscala(c) {
    function sel(rotulo, valores, atual, aoMudar) {
      var s = el('select', { 'aria-label': rotulo });
      valores.forEach(function (v) { s.appendChild(el('option', { value: v, selected: v === atual, texto: String(v) })); });
      s.addEventListener('change', function () { aoMudar(parseInt(s.value, 10)); agendar(); });
      return s;
    }
    function rot(rotulo, chave) {
      var i = el('input', { value: c[chave] || '', maxlength: 60, placeholder: rotulo + ' (opcional)', 'aria-label': rotulo });
      i.addEventListener('input', function () { c[chave] = i.value; agendar(); });
      return i;
    }
    return el('div', { classe: 'editor-escala' }, [
      el('div', { classe: 'editor-escala-faixa' }, [
        sel('Valor inicial', [0, 1], c.min, function (v) { c.min = v; }), el('span', { texto: 'até' }),
        sel('Valor final', [2, 3, 4, 5, 6, 7, 8, 9, 10], c.max, function (v) { c.max = v; }),
      ]),
      el('div', { classe: 'editor-escala-rotulos' }, [rot('Rótulo do menor valor', 'rotuloMin'), rot('Rótulo do maior valor', 'rotuloMax')]),
    ]);
  }

  // Nota: valores de 1 até N, cada um com um texto editável (padrão: 1 a 5, de "Muito ruim" a "Excelente").
  // "Adicionar nota" acrescenta o próximo valor (até o máximo); o X remove o último (até o mínimo).
  function corpoNota(c, i) {
    if (!Array.isArray(c.rotulos) || c.rotulos.length < TIPOS.nota.min) c.rotulos = TIPOS.nota.valores.slice();
    var caixa = el('div', { classe: 'editor-notas' });
    // Tópico (indicador): as perguntas de nota com o mesmo tópico viram um indicador no Resumo (ex.: "Qualidade das
    // entregas"). A lista sugere os tópicos já usados no formulário, para não criar dois parecidos.
    var idLista = 'topicos-' + c.id;
    var usados = [];
    estado.campos.forEach(function (o) {
      var t = o.tipo === 'nota' && o !== c && typeof o.topico === 'string' ? o.topico.trim() : '';
      if (t && usados.indexOf(t) < 0) usados.push(t);
    });
    var topico = el('input', { value: c.topico || '', maxlength: 60, list: idLista, placeholder: 'Ex.: Qualidade das entregas', 'aria-describedby': idLista + '-dica' });
    topico.addEventListener('input', function () { c.topico = topico.value; agendar(); });
    caixa.appendChild(el('label', { classe: 'editor-topico' }, [
      el('span', {}, [icone('insights'), 'Tópico (indicador) ', el('small', { texto: '(opcional)' })]),
      topico,
      el('datalist', { id: idLista }, usados.map(function (t) { return el('option', { value: t }); })),
      el('small', { classe: 'dica', id: idLista + '-dica', texto: 'Perguntas de nota com o mesmo tópico formam um indicador no Resumo (média das médias), com a classificação Excelente, Bom, Atenção ou Crítico.' }),
    ]));
    c.rotulos.forEach(function (rotulo, j) {
      var input = el('input', { value: rotulo, maxlength: 60, placeholder: 'Texto da nota ' + (j + 1) + ' (opcional)', 'aria-label': 'Texto da nota ' + (j + 1) });
      input.addEventListener('input', function () { c.rotulos[j] = input.value; agendar(); });
      var ultima = j === c.rotulos.length - 1;
      caixa.appendChild(el('div', { classe: 'editor-nota' }, [
        el('span', { classe: 'editor-nota-num', texto: String(j + 1) }),
        input,
        ultima && c.rotulos.length > TIPOS.nota.min ? botaoIcone('close', 'Remover a nota ' + (j + 1), function () {
          c.rotulos.pop();
          desenhar({ nota: [i, c.rotulos.length - 1] });
          agendar();
        }) : null,
      ]));
    });
    if (c.rotulos.length < TIPOS.nota.max) {
      caixa.appendChild(el('button', { type: 'button', classe: 'botao-texto', onclick: function () {
        c.rotulos.push('');
        desenhar({ nota: [i, c.rotulos.length - 1] });
        agendar();
      } }, [icone('add'), 'Adicionar nota ' + (c.rotulos.length + 1)]));
    }
    caixa.appendChild(el('p', { classe: 'dica', texto: 'Notas de 1 a ' + c.rotulos.length + ' (de ' + TIPOS.nota.min + ' a ' + TIPOS.nota.max + ' notas). No resumo, a média desta pergunta entra na média geral das notas e no indicador do tópico.' }));
    return caixa;
  }

  function corpoImagem(c) {
    var erro = el('p', { classe: 'aviso erro', role: 'alert', hidden: true });
    var caixa = el('div', { classe: 'editor-imagem' });
    if (c.imagemId) caixa.appendChild(el('img', { src: urlImagem(c.imagemId), alt: c.titulo || 'Imagem do formulário', classe: 'form-imagem' }));
    caixa.appendChild(el('button', { type: 'button', classe: 'botao-texto', onclick: function () {
      escolherArquivo(function (arq) { enviarImagem(arq, false, function (id) { c.imagemId = id; desenhar(); agendar(); }, erro); });
    } }, [icone('add_photo_alternate'), c.imagemId ? 'Trocar imagem' : 'Escolher imagem']));
    caixa.appendChild(erro);
    return caixa;
  }

  var PREVIA = { curta: 'Texto de resposta curta', paragrafo: 'Texto de resposta longa', numero: 'Número', email: 'nome@exemplo.com', data: 'Dia/mês/ano', hora: 'Hora:minuto' };

  function cartaoCampo(c, i) {
    var t = TIPOS[c.tipo];
    var cartao = el('section', { classe: 'cartao editor-campo' + (i === ativo ? ' ativo' : ''), 'data-indice': i, 'aria-label': 'Pergunta ' + (i + 1) });
    cartao.addEventListener('focusin', function () {
      if (ativo === i) return;
      ativo = i;
      lista.querySelectorAll('.editor-campo.ativo').forEach(function (x) { x.classList.remove('ativo'); });
      cartao.classList.add('ativo');
    });

    var alca = el('button', { type: 'button', classe: 'editor-alca', title: 'Arraste para mudar a ordem (ou use as setas do teclado)', 'aria-label': 'Mover a pergunta ' + (i + 1) + ': arraste ou use as setas para cima e para baixo', 'data-alca': i }, [icone('drag_indicator')]);
    alca.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowUp') { e.preventDefault(); mover(i, i - 1, true); }
      if (e.key === 'ArrowDown') { e.preventDefault(); mover(i, i + 1, true); }
    });
    alca.addEventListener('pointerdown', function () { cartao.draggable = true; });

    var titulo = el('input', { classe: 'editor-campo-titulo', value: c.titulo, maxlength: D.limites.titulo, placeholder: c.tipo === 'secao' ? 'Título da seção' : c.tipo === 'imagem' ? 'Título da imagem (opcional)' : 'Pergunta', 'aria-label': 'Título da pergunta ' + (i + 1), 'data-titulo': i });
    titulo.addEventListener('input', function () { c.titulo = titulo.value; agendar(); });

    var tipo = el('select', { classe: 'editor-campo-tipo', 'aria-label': 'Tipo da pergunta ' + (i + 1) });
    Object.keys(TIPOS).forEach(function (k) { tipo.appendChild(el('option', { value: k, selected: k === c.tipo, texto: TIPOS[k].rotulo })); });
    tipo.addEventListener('change', function () { estado.campos[i] = trocarTipo(c, tipo.value); desenhar({ tipo: i }); agendar(); });

    var desc = el('input', { classe: 'editor-campo-desc', value: c.descricao || '', maxlength: D.limites.descricao, placeholder: 'Descrição (opcional)', 'aria-label': 'Descrição da pergunta ' + (i + 1) });
    desc.addEventListener('input', function () { c.descricao = desc.value; agendar(); });

    var corpo = null;
    if (t.opcoes) corpo = corpoOpcoes(c, i);
    else if (c.tipo === 'escala') corpo = corpoEscala(c);
    else if (c.tipo === 'nota') corpo = corpoNota(c, i);
    else if (c.tipo === 'imagem') corpo = corpoImagem(c);
    else if (PREVIA[c.tipo]) corpo = el('p', { classe: 'editor-previa', texto: PREVIA[c.tipo] });

    var obrig = null;
    if (t.resposta) {
      var chk = el('input', { type: 'checkbox', checked: !!c.obrigatorio });
      chk.addEventListener('change', function () { c.obrigatorio = chk.checked; agendar(); });
      obrig = el('label', { classe: 'check editor-obrigatorio' }, [chk, ' Obrigatória']);
    }

    var rodape = el('div', { classe: 'editor-campo-rodape' }, [
      obrig,
      el('span', { classe: 'editor-espaco' }),
      botaoIcone('arrow_upward', 'Mover para cima', function () { mover(i, i - 1); }, { disabled: i === 0 }),
      botaoIcone('arrow_downward', 'Mover para baixo', function () { mover(i, i + 1); }, { disabled: i === estado.campos.length - 1 }),
      botaoIcone('content_copy', 'Duplicar', function () {
        var copia = JSON.parse(JSON.stringify(c));
        copia.id = novoId();
        estado.campos.splice(i + 1, 0, copia);
        ativo = i + 1;
        desenhar({ titulo: i + 1 });
        agendar();
      }),
      botaoIcone('delete', 'Excluir', function () {
        if (!window.confirm('Excluir esta pergunta? As respostas já recebidas para ela deixam de aparecer no resumo e na planilha.')) return;
        estado.campos.splice(i, 1);
        ativo = Math.max(0, Math.min(i, estado.campos.length - 1));
        desenhar();
        agendar();
      }),
    ]);

    cartao.appendChild(el('div', { classe: 'editor-campo-topo' }, [alca, titulo, tipo]));
    cartao.appendChild(desc);
    if (corpo) cartao.appendChild(corpo);
    cartao.appendChild(rodape);
    return cartao;
  }

  // ---------- arrastar e soltar ----------
  var arrastando = null;
  lista.addEventListener('dragstart', function (e) {
    var cartao = e.target.closest('.editor-campo');
    if (!cartao || !cartao.draggable) { e.preventDefault(); return; }
    arrastando = parseInt(cartao.getAttribute('data-indice'), 10);
    cartao.classList.add('arrastando');
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', String(arrastando)); } catch (err) { /* IE */ }
  });
  function destino(y) {
    var cartoes = Array.prototype.slice.call(lista.querySelectorAll('.editor-campo'));
    for (var k = 0; k < cartoes.length; k++) {
      var r = cartoes[k].getBoundingClientRect();
      if (y < r.top + r.height / 2) return k;
    }
    return cartoes.length;
  }
  function limparMarcas() {
    lista.querySelectorAll('.soltar-antes, .soltar-depois').forEach(function (x) { x.classList.remove('soltar-antes', 'soltar-depois'); });
  }
  lista.addEventListener('dragover', function (e) {
    if (arrastando === null) return;
    e.preventDefault();
    limparMarcas();
    var k = destino(e.clientY);
    var cartoes = lista.querySelectorAll('.editor-campo');
    if (k < cartoes.length) cartoes[k].classList.add('soltar-antes');
    else if (cartoes.length) cartoes[cartoes.length - 1].classList.add('soltar-depois');
  });
  lista.addEventListener('drop', function (e) {
    if (arrastando === null) return;
    e.preventDefault();
    var k = destino(e.clientY);
    var de = arrastando;
    arrastando = null;
    limparMarcas();
    mover(de, k > de ? k - 1 : k);
  });
  lista.addEventListener('dragend', function () {
    arrastando = null;
    limparMarcas();
    lista.querySelectorAll('.editor-campo').forEach(function (x) { x.draggable = false; x.classList.remove('arrastando'); });
  });
  document.addEventListener('pointerup', function () {
    if (arrastando === null) lista.querySelectorAll('.editor-campo[draggable="true"]').forEach(function (x) { x.draggable = false; });
  });

  // ---------- desenho ----------
  function desenhar(foco) {
    lista.textContent = '';
    if (!estado.campos.length) lista.appendChild(el('p', { classe: 'cartao vazio', texto: 'Nenhuma pergunta. Use os botões abaixo para adicionar.' }));
    estado.campos.forEach(function (c, i) { lista.appendChild(cartaoCampo(c, i)); });
    if (!foco) return;
    var alvo = null;
    if (foco.titulo !== undefined) alvo = lista.querySelector('[data-titulo="' + foco.titulo + '"]');
    if (foco.alca !== undefined) alvo = lista.querySelector('[data-alca="' + foco.alca + '"]');
    if (foco.tipo !== undefined) alvo = lista.querySelectorAll('.editor-campo-tipo')[foco.tipo];
    if (foco.opcao) {
      var c = lista.querySelectorAll('.editor-campo')[foco.opcao[0]];
      alvo = c && c.querySelectorAll('.editor-opcao input')[foco.opcao[1]];
      if (alvo) alvo.select();
    }
    if (foco.nota) {
      var cn = lista.querySelectorAll('.editor-campo')[foco.nota[0]];
      alvo = cn && cn.querySelectorAll('.editor-nota input')[foco.nota[1]];
    }
    if (alvo) { alvo.focus(); if (alvo.scrollIntoView) alvo.scrollIntoView({ block: 'nearest' }); }
  }

  var barra = el('div', { classe: 'editor-adicionar', role: 'group', 'aria-label': 'Adicionar' }, [
    el('button', { type: 'button', classe: 'botao', onclick: function () { adicionar('multipla'); } }, [icone('add_circle'), 'Adicionar pergunta']),
    el('button', { type: 'button', classe: 'botao secundario', onclick: function () { adicionar('secao'); } }, [icone('title'), 'Título e descrição']),
    el('button', { type: 'button', classe: 'botao secundario', onclick: function () { adicionar('imagem'); } }, [icone('image'), 'Imagem']),
  ]);

  raiz.textContent = '';
  raiz.appendChild(montarCabecalho());
  raiz.appendChild(lista);
  raiz.appendChild(barra);
  desenhar();
})();
