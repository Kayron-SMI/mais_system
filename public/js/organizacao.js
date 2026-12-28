// Organização pessoal: quadro estilo Trello (listas e cartões livres, privados do usuário).
// O servidor devolve o quadro inteiro a cada alteração; aqui só desenhamos e enviamos as ações.
(function () {
  var raiz = document.getElementById('org');
  if (!raiz) return;
  var csrf = raiz.dataset.csrf;
  var eu = Number(raiz.dataset.usuario);
  var D = JSON.parse(document.getElementById('org-dados').textContent);
  var S = D.estado;
  var PESSOAS = D.pessoas;
  var LIM = D.limites;
  var modal = document.getElementById('org-modal');
  var gavArq = document.getElementById('org-arquivados');

  var aberto = null;          // id do cartão aberto no modal
  var atividades = [];        // comentários e atividade do cartão aberto
  var verDetalhes = lerPref('org-detalhes') === '1';
  var verChecklist = false;   // mostra a seção de checklist mesmo vazia (depois de clicar em "Checklist")
  var compondo = null;        // id da lista com o formulário "adicionar cartão" aberto
  var novaLista = false;      // formulário "adicionar lista" aberto
  var pop = null;             // painel suspenso aberto (cor, etiquetas, datas, membros...)

  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var CORES = ['#1976d2', '#0288d1', '#00838f', '#00796b', '#2e7d32', '#558b2f', '#9e9d24', '#f9a825',
    '#ef6c00', '#d84315', '#c62828', '#ad1457', '#6d4c41', '#546e7a', '#212121',
    '#e3f2fd', '#e0f2f1', '#e8f5e9', '#fff8e1', '#fbe9e7', '#fce4ec', '#eceff1'];

  // ---------- Utilidades ----------
  function lerPref(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function gravarPref(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function icone(nome, extra) { return '<span class="material-symbols-outlined' + (extra ? ' ' + extra : '') + '" aria-hidden="true">' + nome + '</span>'; }
  function hojeISO() { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function somarDias(iso, n) { var d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function curta(iso) { return iso ? Number(iso.slice(8, 10)) + ' ' + MESES[Number(iso.slice(5, 7)) - 1] : ''; }
  function br(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : ''; }
  function relativo(ts) {
    var d = new Date(ts);
    var s = (Date.now() - d.getTime()) / 1000;
    if (s < 60) return 'agora mesmo';
    var m = Math.floor(s / 60);
    if (m < 60) return 'há ' + m + (m === 1 ? ' minuto' : ' minutos');
    var h = Math.floor(m / 60);
    if (h < 24) return 'há ' + h + (h === 1 ? ' hora' : ' horas');
    var dias = Math.floor(h / 24);
    if (dias < 7) return 'há ' + dias + (dias === 1 ? ' dia' : ' dias');
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  // Texto preto ou branco, o que tiver mais contraste com a cor de fundo
  function corTexto(hex) {
    var v = [1, 3, 5].map(function (i) {
      var c = parseInt(hex.substr(i, 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    var L = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#1f1f1f' : '#ffffff';
  }
  function estiloCor(hex) { return hex ? 'background:' + hex + ';color:' + corTexto(hex) + ';' : ''; }
  function iniciais(nome) {
    var p = String(nome || '?').replace(/\(.*?\)/g, '').trim().split(/\s+/);
    return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
  }
  function pessoa(id) { for (var i = 0; i < PESSOAS.length; i++) if (PESSOAS[i].id === id) return PESSOAS[i]; return { id: id, nome: 'Usuário' }; }
  function avatar(id, nome) { return '<span class="org-avatar" title="' + esc(nome) + '" style="--h:' + ((id * 47) % 360) + '">' + esc(iniciais(nome)) + '</span>'; }
  function etiqueta(id) { for (var i = 0; i < S.etiquetas.length; i++) if (S.etiquetas[i].id === id) return S.etiquetas[i]; return null; }
  function chipEtiqueta(e, extra) {
    return '<span class="org-etq' + (e.nome ? '' : ' sem-nome') + (extra || '') + '" style="' + estiloCor(e.cor) + '" title="' + esc(e.nome || 'Etiqueta sem nome') + '">' + esc(e.nome) + '</span>';
  }
  function acharCartao(id) {
    for (var i = 0; i < S.listas.length; i++) {
      var l = S.listas[i];
      for (var j = 0; j < l.cartoes.length; j++) if (l.cartoes[j].id === id) return { c: l.cartoes[j], l: l, i: i, j: j };
    }
    // Cartão de outra pessoa, compartilhado comigo: k.comp (só ver, comentar, marcar a checklist e concluir)
    var comp = S.compartilhados || [];
    for (var n = 0; n < comp.length; n++) if (comp[n].id === id) return { c: comp[n], l: null, i: -1, j: -1, comp: true };
    return null;
  }
  function etiquetasDe(c) { return c.etqs || c.etiquetas.map(etiqueta).filter(Boolean); }
  function situacaoPrazo(c) {
    if (!c.prazo) return null;
    var h = hojeISO();
    if (c.concluido) return { classe: 'ok', icone: 'task_alt', texto: curta(c.prazo), nome: 'Concluído' };
    if (c.prazo < h) return { classe: 'vencido', icone: 'event_busy', texto: curta(c.prazo), nome: 'Atrasado' };
    if (c.prazo === h) return { classe: 'alerta', icone: 'alarm', texto: 'Hoje', nome: 'Vence hoje' };
    if (c.prazo === somarDias(h, 1)) return { classe: 'alerta', icone: 'schedule', texto: 'Amanhã', nome: 'Vence amanhã' };
    return { classe: '', icone: 'schedule', texto: curta(c.prazo), nome: 'No prazo' };
  }

  // Aviso no canto inferior direito (window.mostrarAviso, de app.js); tipo padrão: erro
  function aviso(msg, tipo) {
    if (window.mostrarAviso) window.mostrarAviso(msg, tipo || 'erro');
  }

  // Guarda e devolve o que a pessoa estava digitando (e o foco) quando a tela é redesenhada
  function guardar(container) {
    var g = { valores: {}, foco: null };
    container.querySelectorAll('[data-guardar]').forEach(function (el) { g.valores[el.id] = el.value; });
    var a = document.activeElement;
    if (a && a.id && container.contains(a)) g.foco = { id: a.id, ini: a.selectionStart, fim: a.selectionEnd };
    return g;
  }
  function devolver(container, g) {
    Object.keys(g.valores).forEach(function (id) {
      var el = document.getElementById(id);
      if (el && container.contains(el) && el.value !== g.valores[id]) { el.value = g.valores[id]; el.dispatchEvent(new Event('input', { bubbles: true })); }
    });
    if (g.foco) {
      var f = document.getElementById(g.foco.id);
      if (f && container.contains(f)) {
        f.focus();
        try { if (g.foco.ini != null) f.setSelectionRange(g.foco.ini, g.foco.fim); } catch (e) { /* sem seleção */ }
      }
    }
  }

  // ---------- Comunicação com o servidor ----------
  var pendentes = 0;
  function enviar(acao, dados) {
    pendentes++;
    raiz.classList.add('salvando');
    if (modal.open) modal.classList.add('salvando');
    var corpo = new URLSearchParams();
    Object.keys(dados || {}).forEach(function (k) { if (dados[k] != null) corpo.append(k, dados[k]); });
    return fetch('/organizacao/' + acao, { method: 'POST', credentials: 'same-origin', headers: { 'x-csrf-token': csrf }, body: corpo })
      .then(function (r) {
        return r.json().catch(function () {
          return { ok: false, erro: r.status === 403 ? 'Sessão expirada. Recarregue a página (F5).' : 'Não foi possível salvar. Tente de novo.' };
        });
      })
      .then(function (j) {
        if (!j.ok) throw new Error(j.erro || 'Não foi possível salvar.');
        S = j.estado;
        desenhar();
        if (aberto) {
          if (!acharCartao(aberto)) fecharModal();
          else { desenharModal(); carregarAtividades(); }
        }
        return j;
      })
      .catch(function (e) {
        aviso(e.message || 'Sem conexão com o servidor.');
        desenhar(); // desfaz mudanças só visuais (ex.: arrastar)
        throw e;
      })
      .finally(function () {
        pendentes--;
        if (!pendentes) { raiz.classList.remove('salvando'); modal.classList.remove('salvando'); }
      });
  }
  function silencioso(p) { return p.catch(function () { /* erro já avisado */ }); }

  function carregarAtividades() {
    var id = aberto;
    fetch('/organizacao/cartoes/' + id, { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j.ok && aberto === id) { atividades = j.atividades; desenharAtividades(); } })
      .catch(function () { /* mantém a lista anterior */ });
  }

  // ---------- Quadro ----------
  function htmlCartao(c) {
    var sit = situacaoPrazo(c);
    var feitos = c.checklist.filter(function (i) { return i.feito; }).length;
    var etqs = etiquetasDe(c);
    var h = '<li class="ocard' + (c.concluido ? ' concluido' : '') + (c.cor ? ' com-cor' : '') + '" draggable="' + !c.dono_id + '" tabindex="0" data-cartao="' + c.id + '"'
      + ' style="' + estiloCor(c.cor) + '" aria-label="' + esc(c.titulo) + (c.concluido ? ' (concluído)' : '') + '">';
    if (etqs.length) h += '<div class="ocard-etqs">' + etqs.map(function (e) { return chipEtiqueta(e); }).join('') + '</div>';
    h += '<div class="ocard-linha"><button type="button" class="ocard-check" data-acao="concluir" aria-pressed="' + c.concluido + '"'
      + ' title="' + (c.concluido ? 'Marcar como não concluído' : 'Marcar como concluído') + '" aria-label="' + (c.concluido ? 'Marcar como não concluído' : 'Marcar como concluído') + '">'
      + icone(c.concluido ? 'check_circle' : 'radio_button_unchecked', c.concluido ? 'preenchido' : '') + '</button>'
      + '<span class="ocard-titulo">' + esc(c.titulo) + '</span></div>';
    if (c.dono_id) h += '<div class="ocard-dono">' + icone('person') + 'De ' + esc(c.dono_nome) + '</div>';
    var badges = '';
    if (sit) badges += '<span class="prazo-tag ' + sit.classe + '" title="Entrega: ' + br(c.prazo) + ' (' + sit.nome + ')">' + icone(sit.icone) + esc(sit.texto) + '</span>';
    if (c.descricao) badges += '<span class="ocard-badge" title="Tem descrição">' + icone('notes') + '</span>';
    if (c.comentarios) badges += '<span class="ocard-badge" title="' + c.comentarios + ' comentário(s)">' + icone('chat_bubble') + c.comentarios + '</span>';
    if (c.checklist.length) badges += '<span class="ocard-badge' + (feitos === c.checklist.length ? ' completo' : '') + '" title="Checklist">' + icone('check_box') + feitos + '/' + c.checklist.length + '</span>';
    var membros = c.membros.map(function (id) { return avatar(id, pessoa(id).nome); }).join('');
    if (badges || membros) h += '<div class="ocard-rodape"><span class="ocard-badges">' + badges + '</span><span class="org-avatares">' + membros + '</span></div>';
    return h + '</li>';
  }

  function htmlLista(l, i) {
    var h = '<section class="org-lista" data-lista="' + l.id + '" aria-label="Lista ' + esc(l.titulo) + '"' + (l.cor ? ' style="--cor-lista:' + l.cor + '"' : '') + '>'
      + '<header class="org-lista-topo' + (l.cor ? ' com-cor' : '') + '" draggable="true" data-arrastar-lista' + (l.cor ? ' style="' + estiloCor(l.cor) + '"' : '') + '>'
      + '<h2><button type="button" class="org-lista-titulo" data-acao="renomear-lista" title="Clique para renomear">' + esc(l.titulo) + '</button></h2>'
      + '<span class="org-qtd" title="Cartões">' + l.cartoes.length + '</span>'
      + '<details class="menu-pontos"><summary class="icone-botao" aria-label="Ações da lista" title="Ações da lista">' + icone('more_horiz') + '</summary>'
      + '<div class="menu-pontos-lista"><div class="menu-pontos-titulo">Ações da lista</div>'
      + '<button type="button" data-acao="add-cartao">' + icone('add') + 'Adicionar cartão</button>'
      + '<button type="button" data-acao="renomear-lista">' + icone('edit') + 'Renomear</button>'
      + '<button type="button" data-acao="cor-lista">' + icone('palette') + 'Cor da lista</button>'
      + (i > 0 ? '<button type="button" data-acao="lista-esq">' + icone('arrow_back') + 'Mover para a esquerda</button>' : '')
      + (i < S.listas.length - 1 ? '<button type="button" data-acao="lista-dir">' + icone('arrow_forward') + 'Mover para a direita</button>' : '')
      + '<button type="button" data-acao="arquivar-lista">' + icone('inventory_2') + 'Arquivar lista</button>'
      + '<button type="button" data-acao="excluir-lista" class="perigo">' + icone('delete') + 'Excluir lista</button>'
      + '</div></details></header>'
      + '<ol class="org-cartoes">' + l.cartoes.map(htmlCartao).join('') + '</ol>';
    if (compondo === l.id) {
      h += '<form class="org-compor" data-form="cartao">'
        + '<textarea id="org-compor-' + l.id + '" data-guardar rows="2" maxlength="' + LIM.titulo + '" placeholder="Insira um título para este cartão…" aria-label="Título do novo cartão" required></textarea>'
        + '<div class="org-compor-acoes"><button class="botao pequeno">Adicionar cartão</button>'
        + '<button type="button" class="icone-botao escuro" data-acao="cancelar-compor" aria-label="Cancelar">' + icone('close') + '</button></div></form>';
    } else {
      h += '<div class="org-lista-pe"><button type="button" class="org-add" data-acao="add-cartao">' + icone('add') + 'Adicionar um cartão</button></div>';
    }
    return h + '</section>';
  }

  function desenhar() {
    var rolagem = { x: raiz.scrollLeft, listas: {} };
    raiz.querySelectorAll('.org-lista').forEach(function (s) { rolagem.listas[s.dataset.lista] = s.querySelector('.org-cartoes').scrollTop; });
    var g = guardar(raiz);
    // Compartilhados comigo: coluna fixa no começo (não é uma lista: não move, não arrasta), só quando há algum
    var comp = S.compartilhados || [];
    var h = (comp.length ? '<section class="org-compartilhados" aria-label="Compartilhados comigo"><header class="org-lista-topo"><h2>' + icone('group') + 'Compartilhados comigo</h2>'
      + '<span class="org-qtd" title="Cartões">' + comp.length + '</span></header><ol class="org-cartoes">' + comp.map(htmlCartao).join('') + '</ol></section>' : '')
      + S.listas.map(htmlLista).join('');
    if (novaLista) {
      h += '<form class="org-nova-lista org-compor" data-form="lista"><input id="org-nova-lista-txt" data-guardar maxlength="' + LIM.lista + '" placeholder="Insira o título da lista…" aria-label="Título da nova lista" required>'
        + '<div class="org-compor-acoes"><button class="botao pequeno">Adicionar lista</button>'
        + '<button type="button" class="icone-botao escuro" data-acao="cancelar-lista" aria-label="Cancelar">' + icone('close') + '</button></div></form>';
    } else {
      h += '<button type="button" class="org-nova-lista org-add" data-acao="nova-lista">' + icone('add') + (S.listas.length ? 'Adicionar outra lista' : 'Adicionar uma lista') + '</button>';
    }
    raiz.innerHTML = h;
    raiz.scrollLeft = rolagem.x;
    raiz.querySelectorAll('.org-lista').forEach(function (s) { var t = rolagem.listas[s.dataset.lista]; if (t) s.querySelector('.org-cartoes').scrollTop = t; });
    devolver(raiz, g);
    var qtd = document.getElementById('org-qtd-arq');
    qtd.textContent = S.arquivados ? ' (' + S.arquivados + ')' : '';
  }

  function idLista(el) { var s = el.closest('.org-lista'); return s ? Number(s.dataset.lista) : null; }
  function idsListas() { return S.listas.map(function (l) { return l.id; }); }

  // Renomear lista no próprio título
  function renomearLista(id) {
    var s = raiz.querySelector('.org-lista[data-lista="' + id + '"]');
    var l = S.listas.filter(function (x) { return x.id === id; })[0];
    if (!s || !l) return;
    var h2 = s.querySelector('h2');
    h2.innerHTML = '<input class="org-lista-input" maxlength="' + LIM.lista + '" aria-label="Título da lista" value="' + esc(l.titulo) + '">';
    var inp = h2.querySelector('input');
    inp.focus();
    inp.select();
    var feito = false;
    function concluir(salvar) {
      if (feito) return;
      feito = true;
      var v = inp.value.trim();
      if (salvar && v && v !== l.titulo) silencioso(enviar('lista-renomear', { id: id, titulo: v }));
      else desenhar();
    }
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); concluir(true); }
      if (e.key === 'Escape') { e.preventDefault(); concluir(false); }
    });
    inp.addEventListener('blur', function () { concluir(true); });
  }

  raiz.addEventListener('click', function (e) {
    var b = e.target.closest('[data-acao]');
    var lista = idLista(e.target);
    if (b) {
      var a = b.dataset.acao;
      var menu = b.closest('details'); if (menu) menu.open = false;
      if (a === 'concluir') {
        var cid = Number(b.closest('.ocard').dataset.cartao);
        var k = acharCartao(cid);
        if (k) silencioso(enviar('cartao-concluir', { id: cid, concluido: k.c.concluido ? '0' : '1' }));
      } else if (a === 'add-cartao') {
        compondo = lista; novaLista = false; desenhar();
        var t = document.getElementById('org-compor-' + lista); if (t) { t.focus(); t.scrollIntoView({ block: 'nearest' }); }
      } else if (a === 'cancelar-compor') { compondo = null; desenhar(); }
      else if (a === 'nova-lista') { novaLista = true; compondo = null; desenhar(); document.getElementById('org-nova-lista-txt').focus(); }
      else if (a === 'cancelar-lista') { novaLista = false; desenhar(); }
      else if (a === 'renomear-lista') renomearLista(lista);
      else if (a === 'cor-lista') {
        var l = S.listas.filter(function (x) { return x.id === lista; })[0];
        var ancora = raiz.querySelector('.org-lista[data-lista="' + lista + '"] .org-lista-topo');
        abrirCor(ancora, l.cor, 'Cor da lista', function (cor) { return enviar('lista-cor', { id: lista, cor: cor || '' }); });
      } else if (a === 'lista-esq' || a === 'lista-dir') {
        var ids = idsListas(); var i = ids.indexOf(lista); var j = a === 'lista-esq' ? i - 1 : i + 1;
        ids[i] = ids[j]; ids[j] = lista;
        silencioso(enviar('lista-ordem', { ids: ids.join(',') }));
      } else if (a === 'arquivar-lista') silencioso(enviar('lista-arquivar', { id: lista }));
      else if (a === 'excluir-lista') {
        var lx = S.listas.filter(function (x) { return x.id === lista; })[0];
        var n = lx.cartoes.length;
        if (window.confirm('Excluir a lista "' + lx.titulo + '"' + (n ? ' e os ' + n + ' cartão(ões) dela' : '') + '? Não dá para desfazer.\n\nSe quiser só tirar do quadro, use "Arquivar lista".')) {
          silencioso(enviar('lista-excluir', { id: lista }));
        }
      }
      return;
    }
    var card = e.target.closest('.ocard');
    if (card) abrirModal(Number(card.dataset.cartao));
  });

  raiz.addEventListener('submit', function (e) {
    e.preventDefault();
    e.stopPropagation();
    var f = e.target;
    if (f.dataset.form === 'cartao') {
      var t = f.querySelector('textarea');
      var v = t.value.trim();
      if (!v) return;
      var lista = idLista(f);
      silencioso(enviar('cartao-criar', { lista_id: lista, titulo: v }).then(function () {
        var nt = document.getElementById('org-compor-' + lista);
        if (nt) { nt.value = ''; nt.focus(); }
      }));
    } else if (f.dataset.form === 'lista') {
      var inp = f.querySelector('input');
      if (!inp.value.trim()) return;
      silencioso(enviar('lista-criar', { titulo: inp.value.trim() }).then(function () {
        var ni = document.getElementById('org-nova-lista-txt');
        if (ni) { ni.value = ''; ni.focus(); }
        raiz.scrollLeft = raiz.scrollWidth;
      }));
    }
  }, true);

  raiz.addEventListener('keydown', function (e) {
    // Enter no título do novo cartão envia (Shift+Enter quebra a linha); Esc cancela
    if (e.target.matches('.org-compor textarea, .org-compor input')) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.form.requestSubmit(); }
      if (e.key === 'Escape') { compondo = null; novaLista = false; desenhar(); }
      return;
    }
    var card = e.target.closest && e.target.closest('.ocard');
    if (!card || e.target !== card) return;
    var id = Number(card.dataset.cartao);
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirModal(id); return; }
    if (!e.altKey) return;
    var k = acharCartao(id);
    if (!k || k.comp) return;
    var destino = null; var ordem = null;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      var ids = k.l.cartoes.map(function (c) { return c.id; });
      var j = e.key === 'ArrowUp' ? k.j - 1 : k.j + 1;
      if (j < 0 || j >= ids.length) return;
      ids[k.j] = ids[j]; ids[j] = id;
      destino = k.l.id; ordem = ids;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      var li = k.i + (e.key === 'ArrowLeft' ? -1 : 1);
      if (li < 0 || li >= S.listas.length) return;
      destino = S.listas[li].id;
    } else return;
    e.preventDefault();
    silencioso(enviar('cartao-mover', { id: id, lista_id: destino, ids: ordem ? ordem.join(',') : null }).then(function () {
      var c = raiz.querySelector('.ocard[data-cartao="' + id + '"]'); if (c) c.focus();
    }));
  });

  // Fecha os menus ⋯ ao clicar fora
  document.addEventListener('click', function (e) {
    document.querySelectorAll('details.menu-pontos[open]').forEach(function (d) { if (!d.contains(e.target)) d.open = false; });
  });

  // ---------- Arrastar e soltar ----------
  var arr = null;
  raiz.addEventListener('dragstart', function (e) {
    if (e.target.closest('input, textarea')) return;
    var card = e.target.closest('.ocard');
    var topo = !card && e.target.closest('[data-arrastar-lista]');
    if (!card && !topo) return;
    if (card && card.closest('.org-compartilhados')) return;
    arr = card ? { tipo: 'cartao', el: card, id: Number(card.dataset.cartao) } : { tipo: 'lista', el: topo.closest('.org-lista'), id: Number(topo.closest('.org-lista').dataset.lista) };
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', arr.tipo + arr.id); } catch (err) { /* navegador antigo */ }
    var el = arr.el;
    setTimeout(function () { el.classList.add('arrastando'); }, 0);
    raiz.classList.add(card ? 'arrastando-cartao' : 'arrastando-lista');
  });
  raiz.addEventListener('dragover', function (e) {
    if (!arr) return;
    var secao = e.target.closest('.org-lista');
    if (!secao) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (arr.tipo === 'cartao') {
      var ol = secao.querySelector('.org-cartoes');
      var antes = null;
      var cards = ol.querySelectorAll('.ocard:not(.arrastando)');
      for (var i = 0; i < cards.length; i++) {
        var r = cards[i].getBoundingClientRect();
        if (e.clientY < r.top + r.height / 2) { antes = cards[i]; break; }
      }
      if (antes) { if (antes !== arr.el.nextSibling) ol.insertBefore(arr.el, antes); } else if (ol.lastElementChild !== arr.el) ol.appendChild(arr.el);
    } else if (secao !== arr.el) {
      var rs = secao.getBoundingClientRect();
      if (e.clientX < rs.left + rs.width / 2) { if (secao.previousElementSibling !== arr.el) raiz.insertBefore(arr.el, secao); }
      else if (secao.nextElementSibling !== arr.el) raiz.insertBefore(arr.el, secao.nextElementSibling);
    }
  });
  raiz.addEventListener('drop', function (e) { if (arr) e.preventDefault(); });
  raiz.addEventListener('dragend', function () {
    if (!arr) return;
    var a = arr;
    arr = null;
    a.el.classList.remove('arrastando');
    raiz.classList.remove('arrastando-cartao', 'arrastando-lista');
    if (a.tipo === 'cartao') {
      var destino = idLista(a.el);
      var ol = a.el.parentElement;
      var ids = Array.prototype.map.call(ol.querySelectorAll('.ocard'), function (c) { return Number(c.dataset.cartao); });
      var k = acharCartao(a.id);
      var antes = S.listas.filter(function (l) { return l.id === destino; })[0].cartoes.map(function (c) { return c.id; });
      if (k && (k.l.id !== destino || antes.join(',') !== ids.join(','))) silencioso(enviar('cartao-mover', { id: a.id, lista_id: destino, ids: ids.join(',') }));
    } else {
      var novos = Array.prototype.map.call(raiz.querySelectorAll('.org-lista'), function (s) { return Number(s.dataset.lista); });
      if (novos.join(',') !== idsListas().join(',')) silencioso(enviar('lista-ordem', { ids: novos.join(',') }));
    }
  });

  // ---------- Painel suspenso (cor, etiquetas, datas, membros) ----------
  function fecharPop() { if (pop) { pop.remove(); pop = null; } }
  function abrirPop(ancora, titulo, corpo, montar) {
    fecharPop();
    pop = document.createElement('div');
    pop.className = 'org-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', titulo);
    pop.innerHTML = '<div class="org-pop-topo"><strong>' + esc(titulo) + '</strong><button type="button" class="icone-botao escuro" data-pop-fechar aria-label="Fechar">' + icone('close') + '</button></div><div class="org-pop-corpo">' + corpo + '</div>';
    (modal.open ? modal : document.body).appendChild(pop);
    var r = ancora.getBoundingClientRect();
    var w = Math.min(320, window.innerWidth - 16);
    pop.style.width = w + 'px';
    pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
    var top = r.bottom + 6;
    pop.style.top = top + 'px';
    var alt = pop.offsetHeight;
    if (top + alt > window.innerHeight - 8) pop.style.top = Math.max(8, r.top - alt - 6) + 'px';
    pop.querySelector('[data-pop-fechar]').addEventListener('click', fecharPop);
    pop.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); var a = ancora; fecharPop(); if (a && a.focus) a.focus(); } });
    if (montar) montar(pop);
    var foco = pop.querySelector('[autofocus], input, button:not([data-pop-fechar])');
    if (foco) foco.focus();
    return pop;
  }
  document.addEventListener('mousedown', function (e) {
    if (pop && !pop.contains(e.target) && !e.target.closest('[data-abre-pop]')) fecharPop();
  });

  // Seletor de cor: paleta pronta + qualquer cor (seletor do sistema) ou hexadecimal
  function htmlSeletorCor(atual) {
    var v = atual || '#1976d2';
    return '<div class="org-cores" role="group" aria-label="Cores prontas">' + CORES.map(function (c) {
      return '<button type="button" class="org-cor' + (atual === c ? ' ativa' : '') + '" data-cor="' + c + '" style="background:' + c + '" title="' + c + '" aria-label="Cor ' + c + '"></button>';
    }).join('') + '</div>'
      + '<label class="org-cor-livre">Qualquer cor ou código hexadecimal<span class="org-cor-linha">'
      + '<input type="color" data-cor-sel value="' + esc(v) + '" aria-label="Escolher qualquer cor">'
      + '<input type="text" data-cor-hex value="' + esc(atual || '') + '" maxlength="7" placeholder="#RRGGBB" spellcheck="false" aria-label="Código hexadecimal"></span></label>'
      + '<div class="org-cor-previa" data-cor-previa>Prévia</div>';
  }
  function ligarSeletorCor(p) {
    var sel = p.querySelector('[data-cor-sel]');
    var hex = p.querySelector('[data-cor-hex]');
    var previa = p.querySelector('[data-cor-previa]');
    function atualizar(v) {
      var ok = /^#[0-9a-fA-F]{6}$/.test(v);
      hex.classList.toggle('invalido', !!v && !ok);
      previa.setAttribute('style', ok ? estiloCor(v) : '');
      p.querySelectorAll('.org-cor').forEach(function (b) { b.classList.toggle('ativa', b.dataset.cor === v.toLowerCase()); });
    }
    p.querySelectorAll('.org-cor').forEach(function (b) {
      b.addEventListener('click', function () { hex.value = b.dataset.cor; sel.value = b.dataset.cor; atualizar(b.dataset.cor); });
    });
    sel.addEventListener('input', function () { hex.value = sel.value; atualizar(sel.value); });
    hex.addEventListener('input', function () {
      var v = hex.value.trim();
      if (v && v[0] !== '#') { v = '#' + v; hex.value = v; }
      if (/^#[0-9a-fA-F]{6}$/.test(v)) sel.value = v.toLowerCase();
      atualizar(v);
    });
    atualizar(hex.value);
    return function valor() { return hex.value.trim().toLowerCase(); };
  }
  function abrirCor(ancora, atual, titulo, aplicar) {
    abrirPop(ancora, titulo, htmlSeletorCor(atual)
      + '<div class="org-pop-acoes"><button type="button" class="botao pequeno" data-aplicar>Aplicar</button>'
      + (atual ? '<button type="button" class="botao-texto perigo" data-remover>Remover cor</button>' : '') + '</div>', function (p) {
      var valor = ligarSeletorCor(p);
      p.querySelector('[data-aplicar]').addEventListener('click', function () {
        var v = valor();
        if (!/^#[0-9a-f]{6}$/.test(v)) { aviso('Escolha uma cor da paleta ou digite um código no formato #RRGGBB.'); return; }
        silencioso(aplicar(v).then(fecharPop));
      });
      var rem = p.querySelector('[data-remover]');
      if (rem) rem.addEventListener('click', function () { silencioso(aplicar(null).then(fecharPop)); });
    });
  }

  function abrirEtiquetas(ancora, k) {
    var marcadas = k.c.etiquetas;
    var corpo = '<input type="search" data-filtro placeholder="Buscar etiquetas…" aria-label="Buscar etiquetas">'
      + '<ul class="org-pop-lista">' + S.etiquetas.map(function (e) {
        var on = marcadas.indexOf(e.id) !== -1;
        return '<li data-nome="' + esc((e.nome || '').toLowerCase()) + '"><button type="button" class="org-etq-opcao" data-etq="' + e.id + '" aria-pressed="' + on + '">'
          + icone(on ? 'check_box' : 'check_box_outline_blank') + chipEtiqueta(e, ' larga') + '</button>'
          + '<button type="button" class="icone-botao escuro" data-editar-etq="' + e.id + '" aria-label="Editar etiqueta" title="Editar">' + icone('edit') + '</button></li>';
      }).join('') + '</ul>'
      + '<button type="button" class="botao secundario pequeno largo" data-nova-etq>' + icone('add') + 'Criar nova etiqueta</button>';
    abrirPop(ancora, 'Etiquetas', corpo, function (p) {
      p.querySelector('[data-filtro]').addEventListener('input', function (e) {
        var t = e.target.value.trim().toLowerCase();
        p.querySelectorAll('.org-pop-lista li').forEach(function (li) { li.hidden = t && li.dataset.nome.indexOf(t) === -1; });
      });
      p.querySelectorAll('[data-etq]').forEach(function (b) {
        b.addEventListener('click', function () {
          var on = b.getAttribute('aria-pressed') !== 'true';
          silencioso(enviar('cartao-etiqueta', { id: k.c.id, etiqueta_id: b.dataset.etq, marcar: on ? '1' : '0' }).then(function () {
            var nk = acharCartao(k.c.id); if (nk) abrirEtiquetas(ancoraModal('etiquetas') || ancora, nk);
          }));
        });
      });
      p.querySelectorAll('[data-editar-etq]').forEach(function (b) {
        b.addEventListener('click', function () { editarEtiqueta(ancora, k, etiqueta(Number(b.dataset.editarEtq))); });
      });
      p.querySelector('[data-nova-etq]').addEventListener('click', function () { editarEtiqueta(ancora, k, null); });
    });
  }
  function editarEtiqueta(ancora, k, e) {
    abrirPop(ancora, e ? 'Editar etiqueta' : 'Criar etiqueta',
      '<label>Nome (opcional)<input data-etq-nome maxlength="' + LIM.etiqueta + '" value="' + esc(e ? e.nome : '') + '" autofocus></label>'
      + htmlSeletorCor(e ? e.cor : '#1976d2')
      + '<div class="org-pop-acoes"><button type="button" class="botao pequeno" data-salvar>' + (e ? 'Salvar' : 'Criar') + '</button>'
      + '<button type="button" class="botao-texto" data-voltar>Voltar</button>'
      + (e ? '<button type="button" class="botao-texto perigo" data-excluir>Excluir</button>' : '') + '</div>', function (p) {
      var valor = ligarSeletorCor(p);
      function voltar() { var nk = acharCartao(k.c.id); if (nk) abrirEtiquetas(ancoraModal('etiquetas') || ancora, nk); }
      p.querySelector('[data-voltar]').addEventListener('click', voltar);
      p.querySelector('[data-salvar]').addEventListener('click', function () {
        var cor = valor();
        if (!/^#[0-9a-f]{6}$/.test(cor)) { aviso('Escolha uma cor da paleta ou digite um código no formato #RRGGBB.'); return; }
        var dados = { id: k.c.id, nome: p.querySelector('[data-etq-nome]').value, cor: cor };
        if (e) dados.etiqueta_id = e.id;
        silencioso(enviar(e ? 'etiqueta-editar' : 'etiqueta-criar', dados).then(voltar));
      });
      var ex = p.querySelector('[data-excluir]');
      if (ex) ex.addEventListener('click', function () {
        if (window.confirm('Excluir esta etiqueta? Ela sai de todos os cartões.')) silencioso(enviar('etiqueta-excluir', { id: k.c.id, etiqueta_id: e.id }).then(voltar));
      });
    });
  }

  function abrirDatas(ancora, k) {
    abrirPop(ancora, 'Datas',
      '<label>Data de início<input type="date" data-inicio value="' + esc(k.c.inicio || '') + '"></label>'
      + '<label>Data de entrega<input type="date" data-prazo value="' + esc(k.c.prazo || '') + '"></label>'
      + '<div class="org-pop-acoes"><button type="button" class="botao pequeno" data-salvar>Salvar</button>'
      + ((k.c.inicio || k.c.prazo) ? '<button type="button" class="botao-texto perigo" data-remover>Remover datas</button>' : '') + '</div>', function (p) {
      p.querySelector('[data-salvar]').addEventListener('click', function () {
        silencioso(enviar('cartao-datas', { id: k.c.id, inicio: p.querySelector('[data-inicio]').value, prazo: p.querySelector('[data-prazo]').value }).then(fecharPop));
      });
      var rem = p.querySelector('[data-remover]');
      if (rem) rem.addEventListener('click', function () { silencioso(enviar('cartao-datas', { id: k.c.id, inicio: '', prazo: '' }).then(fecharPop)); });
    });
  }

  function abrirMembros(ancora, k) {
    abrirPop(ancora, 'Membros',
      '<input type="search" data-filtro placeholder="Buscar pessoas…" aria-label="Buscar pessoas" autofocus>'
      + '<p class="dica pequena">Quem você marcar é avisado e vê <strong>este cartão inteiro</strong> (descrição, comentários e checklist), comenta, marca a checklist e conclui. O resto do quadro continua só seu.</p>'
      + '<ul class="org-pop-lista">' + PESSOAS.filter(function (u) { return u.pode || k.c.membros.indexOf(u.id) !== -1; }).map(function (u) {
        var marcada = k.c.membros.indexOf(u.id) !== -1;
        var on = marcada && (k.c.compartilhado || []).indexOf(u.id) !== -1; // marcação antiga: ainda não compartilha
        return '<li data-nome="' + esc(u.nome.toLowerCase()) + '"><button type="button" class="org-pessoa" data-pessoa="' + u.id + '" aria-pressed="' + on + '">'
          + avatar(u.id, u.nome) + '<span>' + esc(u.nome) + (u.id === eu ? ' (você)' : '') + (marcada && !on ? '<small>Marcada antes, sem ver o cartão. Clique para compartilhar.</small>' : '') + '</span>' + (on ? icone('check', 'marcado') : '') + '</button></li>';
      }).join('') + '</ul>', function (p) {
      p.querySelector('[data-filtro]').addEventListener('input', function (e) {
        var t = e.target.value.trim().toLowerCase();
        p.querySelectorAll('.org-pop-lista li').forEach(function (li) { li.hidden = t && li.dataset.nome.indexOf(t) === -1; });
      });
      p.querySelectorAll('[data-pessoa]').forEach(function (b) {
        b.addEventListener('click', function () {
          var on = b.getAttribute('aria-pressed') !== 'true';
          silencioso(enviar('cartao-membro', { id: k.c.id, usuario_id: b.dataset.pessoa, marcar: on ? '1' : '0' }).then(function () {
            var nk = acharCartao(k.c.id); if (nk) abrirMembros(ancoraModal('membros') || ancora, nk);
          }));
        });
      });
    });
  }

  function abrirAdicionar(ancora) {
    var itens = [['etiquetas', 'sell', 'Etiquetas', 'Organize, categorize e priorize'], ['datas', 'schedule', 'Datas', 'Início e data de entrega'],
      ['checklist', 'check_box', 'Checklist', 'Adicione subtarefas'], ['membros', 'person_add', 'Membros', 'Compartilhe o cartão'], ['cor', 'palette', 'Cor do cartão', 'Qualquer cor ou hexadecimal']];
    abrirPop(ancora, 'Adicionar ao cartão', '<div class="org-pop-menu">' + itens.map(function (i) {
      return '<button type="button" data-ir="' + i[0] + '">' + icone(i[1]) + '<span><strong>' + i[2] + '</strong><small>' + i[3] + '</small></span></button>';
    }).join('') + '</div>', function (p) {
      p.querySelectorAll('[data-ir]').forEach(function (b) {
        b.addEventListener('click', function () { acaoModal(b.dataset.ir, ancoraModal(b.dataset.ir) || ancora); });
      });
    });
  }

  // ---------- Modal do cartão ----------
  function ancoraModal(nome) { return modal.querySelector('[data-m="' + nome + '"]'); }

  function abrirModal(id) {
    aberto = id;
    atividades = [];
    verChecklist = false;
    desenharModal();
    if (typeof modal.showModal === 'function') { if (!modal.open) modal.showModal(); } else modal.setAttribute('open', '');
    ajustarTitulo(); // a altura só é medida com o modal visível
    carregarAtividades();
  }
  function fecharModal() {
    fecharPop();
    if (modal.open) modal.close();
    var id = aberto;
    aberto = null;
    var c = id && raiz.querySelector('.ocard[data-cartao="' + id + '"]');
    if (c) c.focus();
  }
  // Fechado, o modal fica vazio: nada do cartão anterior sobra para o próximo
  modal.addEventListener('close', function () { fecharPop(); aberto = null; modal.innerHTML = ''; delete modal.dataset.cartao; });
  modal.addEventListener('cancel', function (e) { if (pop) { e.preventDefault(); fecharPop(); } });
  modal.addEventListener('click', function (e) { if (e.target === modal) fecharModal(); });

  function desenharModal() {
    var k = acharCartao(aberto);
    if (!k) return;
    if (k.comp) { desenharCompartilhado(k.c); return; }
    var c = k.c;
    // O que está sendo digitado só é mantido ao redesenhar o MESMO cartão. Antes, ao abrir outro cartão, o texto do
    // anterior (que ficava escondido no modal) voltava para o novo: a descrição do primeiro aparecia no segundo.
    var g = modal.dataset.cartao === String(c.id) ? guardar(modal) : { valores: {}, foco: null };
    var sit = situacaoPrazo(c);
    var feitos = c.checklist.filter(function (i) { return i.feito; }).length;
    var pct = c.checklist.length ? Math.round(feitos / c.checklist.length * 100) : 0;
    var etqs = c.etiquetas.map(etiqueta).filter(Boolean);
    var h = '<div class="org-m">'
      + (c.cor ? '<div class="org-m-capa" style="background:' + c.cor + '" aria-hidden="true"></div>' : '')
      + '<header class="org-m-topo"><label class="org-m-lista">' + icone('view_column') + '<span class="sr-only">Lista</span><select id="org-m-lista" aria-label="Mover para a lista">'
      + S.listas.map(function (l) { return '<option value="' + l.id + '"' + (l.id === k.l.id ? ' selected' : '') + '>' + esc(l.titulo) + '</option>'; }).join('')
      + '</select></label><span class="org-m-acoes">'
      + '<button type="button" class="icone-botao escuro" data-m="cor" data-abre-pop title="Cor do cartão" aria-label="Cor do cartão">' + icone('palette') + '</button>'
      + '<details class="menu-pontos"><summary class="icone-botao escuro" aria-label="Mais ações" title="Mais ações">' + icone('more_horiz') + '</summary><div class="menu-pontos-lista">'
      + '<button type="button" data-m="arquivar">' + icone('inventory_2') + 'Arquivar cartão</button>'
      + '<button type="button" data-m="excluir" class="perigo">' + icone('delete') + 'Excluir cartão</button></div></details>'
      + '<button type="button" class="icone-botao escuro" data-m="fechar" aria-label="Fechar" title="Fechar">' + icone('close') + '</button></span></header>'
      + '<div class="org-m-corpo"><div class="org-m-principal">'
      + '<div class="org-m-titulo-linha"><button type="button" class="ocard-check grande" data-m="concluir" aria-pressed="' + c.concluido + '" title="' + (c.concluido ? 'Marcar como não concluído' : 'Marcar como concluído') + '" aria-label="' + (c.concluido ? 'Marcar como não concluído' : 'Marcar como concluído') + '">'
      + icone(c.concluido ? 'check_circle' : 'radio_button_unchecked', c.concluido ? 'preenchido' : '') + '</button>'
      + '<textarea id="org-m-titulo" class="org-m-titulo" rows="1" maxlength="' + LIM.titulo + '" aria-label="Título do cartão">' + esc(c.titulo) + '</textarea></div>'
      + '<div class="org-m-botoes">'
      + '<button type="button" class="org-chip-botao" data-m="adicionar" data-abre-pop>' + icone('add') + 'Adicionar</button>'
      + '<button type="button" class="org-chip-botao" data-m="etiquetas" data-abre-pop>' + icone('sell') + 'Etiquetas</button>'
      + '<button type="button" class="org-chip-botao" data-m="datas" data-abre-pop>' + icone('schedule') + 'Datas</button>'
      + '<button type="button" class="org-chip-botao" data-m="checklist">' + icone('check_box') + 'Checklist</button>'
      + '<button type="button" class="org-chip-botao" data-m="membros" data-abre-pop>' + icone('person_add') + 'Membros</button>'
      + '</div>';
    var info = '';
    if (c.membros.length) info += '<div><h3>Membros</h3><div class="org-avatares grandes">' + c.membros.map(function (id) { return avatar(id, pessoa(id).nome); }).join('')
      + '<button type="button" class="org-mais" data-m="membros" data-abre-pop aria-label="Marcar pessoas">' + icone('add') + '</button></div></div>';
    if (etqs.length) info += '<div><h3>Etiquetas</h3><div class="org-etqs-linha">' + etqs.map(function (e) { return chipEtiqueta(e, ' larga'); }).join('')
      + '<button type="button" class="org-mais" data-m="etiquetas" data-abre-pop aria-label="Escolher etiquetas">' + icone('add') + '</button></div></div>';
    if (c.inicio || c.prazo) {
      info += '<div><h3>' + (c.inicio && c.prazo ? 'Datas' : c.prazo ? 'Data de entrega' : 'Data de início') + '</h3><button type="button" class="org-chip-botao" data-m="datas" data-abre-pop>'
        + esc((c.inicio ? br(c.inicio) : '') + (c.inicio && c.prazo ? ' – ' : '') + (c.prazo ? br(c.prazo) : ''))
        + (sit ? ' <span class="prazo-tag ' + sit.classe + '">' + icone(sit.icone) + esc(sit.nome) + '</span>' : '') + icone('expand_more') + '</button></div>';
    }
    if (info) h += '<div class="org-m-info">' + info + '</div>';
    h += '<section class="org-m-secao"><h3>' + icone('notes') + 'Descrição</h3>'
      + '<textarea id="org-m-desc" data-guardar rows="4" maxlength="' + LIM.descricao + '" placeholder="Adicione uma descrição mais detalhada…" aria-label="Descrição">' + esc(c.descricao || '') + '</textarea>'
      + '<div class="org-salvar-linha" data-desc-acoes hidden><button type="button" class="botao pequeno" data-m="salvar-desc">Salvar</button><button type="button" class="botao-texto" data-m="cancelar-desc">Cancelar</button></div></section>';
    if (c.checklist.length || verChecklist) {
      h += '<section class="org-m-secao"><h3>' + icone('check_box') + 'Checklist</h3>'
        + '<div class="org-progresso" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '" aria-label="Progresso da checklist"><span>' + pct + '%</span><div class="org-barra"><div style="transform:scaleX(' + (pct / 100) + ')" class="' + (pct === 100 ? 'completa' : '') + '"></div></div></div>'
        + '<ul class="org-checklist">' + c.checklist.map(function (i) {
          return '<li data-item="' + i.id + '"><label class="check"><input type="checkbox" data-m="check-marcar"' + (i.feito ? ' checked' : '') + '><span class="' + (i.feito ? 'feito' : '') + '">' + esc(i.texto) + '</span></label>'
            + '<button type="button" class="icone-botao escuro" data-m="check-editar" aria-label="Editar item" title="Editar">' + icone('edit') + '</button>'
            + '<button type="button" class="icone-botao escuro" data-m="check-excluir" aria-label="Excluir item" title="Excluir">' + icone('delete') + '</button></li>';
        }).join('') + '</ul>'
        + '<form class="org-check-novo" data-m-form="check"><input id="org-m-check-novo" data-guardar maxlength="' + LIM.item + '" placeholder="Adicionar um item…" aria-label="Novo item da checklist">'
        + '<button class="botao pequeno">Adicionar</button></form></section>';
    }
    h += '</div>' + htmlLateral() + '</div></div>';
    modal.innerHTML = h;
    modal.dataset.cartao = String(c.id);
    ajustarTitulo();
    desenharAtividades();
    devolver(modal, g);
  }

  // Comentários e atividade: iguais no cartão próprio e no compartilhado
  function htmlLateral() {
    return '<aside class="org-m-lateral"><div class="org-m-lat-topo"><h3>' + icone('forum') + 'Comentários e atividade</h3>'
      + '<button type="button" class="org-chip-botao" data-m="detalhes" aria-pressed="' + verDetalhes + '">' + (verDetalhes ? 'Ocultar detalhes' : 'Mostrar detalhes') + '</button></div>'
      + '<form class="org-comentar" data-m-form="comentario"><textarea id="org-m-coment" data-guardar rows="2" maxlength="' + LIM.comentario + '" placeholder="Escrever um comentário…" aria-label="Escrever um comentário"></textarea>'
      + '<div class="org-salvar-linha" data-coment-acoes hidden><button class="botao pequeno">Salvar</button></div></form>'
      + '<ol class="org-atividades" id="org-m-atividades"></ol></aside>';
  }

  // Cartão de outra pessoa: título, descrição, etiquetas e datas só para ver
  function desenharCompartilhado(c) {
    var g = modal.dataset.cartao === String(c.id) ? guardar(modal) : { valores: {}, foco: null };
    var sit = situacaoPrazo(c);
    var feitos = c.checklist.filter(function (i) { return i.feito; }).length;
    var rot = c.concluido ? 'Marcar como não concluído' : 'Marcar como concluído';
    var h = '<div class="org-m">' + (c.cor ? '<div class="org-m-capa" style="background:' + c.cor + '" aria-hidden="true"></div>' : '')
      + '<header class="org-m-topo"><span class="org-m-dono">' + icone('group') + 'Compartilhado por ' + esc(c.dono_nome) + '</span><span class="org-m-acoes">'
      + '<button type="button" class="botao-texto" data-m="sair">' + icone('logout') + 'Sair do cartão</button>'
      + '<button type="button" class="icone-botao escuro" data-m="fechar" aria-label="Fechar" title="Fechar">' + icone('close') + '</button></span></header>'
      + '<div class="org-m-corpo"><div class="org-m-principal"><div class="org-m-titulo-linha">'
      + '<button type="button" class="ocard-check grande" data-m="concluir" aria-pressed="' + c.concluido + '" title="' + rot + '" aria-label="' + rot + '">'
      + icone(c.concluido ? 'check_circle' : 'radio_button_unchecked', c.concluido ? 'preenchido' : '') + '</button><h2 class="org-m-titulo-fixo">' + esc(c.titulo) + '</h2></div>'
      + '<div class="org-m-info"><div><h3>Participam</h3><div class="org-avatares grandes">' + avatar(c.dono_id, c.dono_nome) + c.membros.map(function (id) { return avatar(id, pessoa(id).nome); }).join('') + '</div></div>'
      + (c.etqs.length ? '<div><h3>Etiquetas</h3><div class="org-etqs-linha">' + c.etqs.map(function (e) { return chipEtiqueta(e, ' larga'); }).join('') + '</div></div>' : '')
      + (c.inicio || c.prazo ? '<div><h3>Datas</h3><p class="org-m-datas">' + esc((c.inicio ? br(c.inicio) : '') + (c.inicio && c.prazo ? ' – ' : '') + (c.prazo ? br(c.prazo) : ''))
        + (sit ? ' <span class="prazo-tag ' + sit.classe + '">' + icone(sit.icone) + esc(sit.nome) + '</span>' : '') + '</p></div>' : '') + '</div>'
      + (c.descricao ? '<section class="org-m-secao"><h3>' + icone('notes') + 'Descrição</h3><p class="texto-livre">' + esc(c.descricao) + '</p></section>' : '')
      + (c.checklist.length ? '<section class="org-m-secao"><h3>' + icone('check_box') + 'Checklist <small class="contagem">(' + feitos + ' de ' + c.checklist.length + ')</small></h3><ul class="org-checklist">'
        + c.checklist.map(function (i) {
          return '<li data-item="' + i.id + '"><label class="check"><input type="checkbox" data-m="check-marcar"' + (i.feito ? ' checked' : '') + '><span class="' + (i.feito ? 'feito' : '') + '">' + esc(i.texto) + '</span></label></li>';
        }).join('') + '</ul></section>' : '')
      + '</div>' + htmlLateral() + '</div></div>';
    modal.innerHTML = h;
    modal.dataset.cartao = String(c.id);
    desenharAtividades();
    devolver(modal, g);
  }

  function ajustarTitulo() {
    var t = document.getElementById('org-m-titulo');
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = t.scrollHeight + 'px';
  }

  function desenharAtividades() {
    var ol = document.getElementById('org-m-atividades');
    if (!ol) return;
    var lista = atividades.filter(function (a) { return verDetalhes || a.tipo === 'comentario'; });
    if (!lista.length) {
      ol.innerHTML = '<li class="dica">' + (verDetalhes ? 'Nenhuma atividade ainda.' : 'Nenhum comentário. Use "Mostrar detalhes" para ver a atividade do cartão.') + '</li>';
      return;
    }
    ol.innerHTML = lista.map(function (a) {
      var quando = '<time datetime="' + esc(a.criado_em) + '" title="' + esc(new Date(a.criado_em).toLocaleString('pt-BR')) + '">' + esc(relativo(a.criado_em)) + '</time>';
      if (a.tipo === 'comentario') {
        return '<li class="org-ativ comentario">' + avatar(a.usuario_id || 0, a.autor) + '<div><div><strong>' + esc(a.autor) + '</strong> ' + quando + '</div>'
          + '<div class="org-balao">' + esc(a.texto) + '</div>'
          + (a.usuario_id === eu ? '<button type="button" class="botao-texto perigo" data-m="comentario-excluir" data-comentario="' + a.id + '">Excluir</button>' : '') + '</div></li>';
      }
      return '<li class="org-ativ">' + avatar(a.usuario_id || 0, a.autor) + '<div><strong>' + esc(a.autor) + '</strong> ' + esc(a.texto) + '<div>' + quando + '</div></div></li>';
    }).join('');
  }

  function acaoModal(a, alvo) {
    var k = acharCartao(aberto);
    if (!k) return;
    var id = k.c.id;
    if (a === 'fechar') fecharModal();
    else if (a === 'concluir') silencioso(enviar('cartao-concluir', { id: id, concluido: k.c.concluido ? '0' : '1' }));
    else if (a === 'sair') {
      if (window.confirm('Sair do cartão "' + k.c.titulo + '"? Ele some dos seus compartilhados; só quem criou pode marcar você de novo.')) {
        silencioso(enviar('cartao-sair', { id: id }).then(function () { aviso('Você saiu do cartão.', 'ok'); }));
      }
    }
    else if (a === 'cor') abrirCor(ancoraModal('cor'), k.c.cor, 'Cor do cartão', function (cor) { return enviar('cartao-cor', { id: id, cor: cor || '' }); });
    else if (a === 'adicionar') abrirAdicionar(alvo);
    else if (a === 'etiquetas') abrirEtiquetas(alvo, k);
    else if (a === 'datas') abrirDatas(alvo, k);
    else if (a === 'membros') abrirMembros(alvo, k);
    else if (a === 'checklist') {
      fecharPop();
      verChecklist = true;
      desenharModal();
      var n = document.getElementById('org-m-check-novo'); if (n) { n.focus(); n.scrollIntoView({ block: 'nearest' }); }
    } else if (a === 'arquivar') silencioso(enviar('cartao-arquivar', { id: id }).then(function () { fecharModal(); aviso('Cartão arquivado. Para trazer de volta, use "Arquivados" no topo do quadro.', 'ok'); }));
    else if (a === 'excluir') {
      if (window.confirm('Excluir o cartão "' + k.c.titulo + '"? Não dá para desfazer.\n\nSe quiser só tirar do quadro, use "Arquivar cartão".')) {
        silencioso(enviar('cartao-excluir', { id: id }).then(fecharModal));
      }
    } else if (a === 'detalhes') {
      verDetalhes = !verDetalhes;
      gravarPref('org-detalhes', verDetalhes ? '1' : '0');
      alvo.setAttribute('aria-pressed', String(verDetalhes));
      alvo.textContent = verDetalhes ? 'Ocultar detalhes' : 'Mostrar detalhes';
      desenharAtividades();
    } else if (a === 'salvar-desc') {
      // Salvou: avisa e fecha o cartão (em erro, o aviso de erro aparece e o cartão continua aberto com o texto)
      silencioso(enviar('cartao-descricao', { id: id, descricao: document.getElementById('org-m-desc').value }).then(function () {
        fecharModal();
        aviso('Descrição salva.', 'ok');
      }));
    }
    else if (a === 'cancelar-desc') {
      var d = document.getElementById('org-m-desc');
      d.value = k.c.descricao || '';
      d.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (a === 'check-marcar') {
      silencioso(enviar('check-marcar', { item: alvo.closest('li').dataset.item, feito: alvo.checked ? '1' : '0' }));
    } else if (a === 'check-excluir') silencioso(enviar('check-excluir', { item: alvo.closest('li').dataset.item }));
    else if (a === 'check-editar') {
      var li = alvo.closest('li');
      var item = k.c.checklist.filter(function (i) { return String(i.id) === li.dataset.item; })[0];
      li.innerHTML = '<input class="org-check-edit" maxlength="' + LIM.item + '" value="' + esc(item.texto) + '" aria-label="Texto do item">'
        + '<button type="button" class="botao pequeno" data-salvar-item>Salvar</button>';
      var inp = li.querySelector('input');
      inp.focus();
      var salvar = function () { var v = inp.value.trim(); if (v && v !== item.texto) silencioso(enviar('check-editar', { item: item.id, texto: v })); else desenharModal(); };
      li.querySelector('[data-salvar-item]').addEventListener('click', salvar);
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); salvar(); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); desenharModal(); }
      });
    } else if (a === 'comentario-excluir') {
      if (window.confirm('Excluir este comentário?')) silencioso(enviar('comentario-excluir', { comentario: alvo.dataset.comentario }));
    }
  }

  modal.addEventListener('click', function (e) {
    var b = e.target.closest('[data-m]');
    if (!b || b.matches('input[type=checkbox]')) return;
    var menu = b.closest('details'); if (menu) menu.open = false;
    acaoModal(b.dataset.m, b);
  });
  modal.addEventListener('change', function (e) {
    if (e.target.id === 'org-m-lista') {
      silencioso(enviar('cartao-mover', { id: aberto, lista_id: e.target.value }));
    } else if (e.target.matches('[data-m="check-marcar"]')) acaoModal('check-marcar', e.target);
  });
  modal.addEventListener('input', function (e) {
    var k = acharCartao(aberto);
    if (!k) return;
    if (e.target.id === 'org-m-titulo') ajustarTitulo();
    if (e.target.id === 'org-m-desc') modal.querySelector('[data-desc-acoes]').hidden = e.target.value === (k.c.descricao || '');
    if (e.target.id === 'org-m-coment') modal.querySelector('[data-coment-acoes]').hidden = !e.target.value.trim();
  });
  modal.addEventListener('keydown', function (e) {
    if (e.target.id === 'org-m-titulo' && e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
  });
  modal.addEventListener('focusout', function (e) {
    if (e.target.id !== 'org-m-titulo') return;
    var k = acharCartao(aberto);
    var v = e.target.value.replace(/\s+/g, ' ').trim();
    if (!k) return;
    if (!v) { e.target.value = k.c.titulo; ajustarTitulo(); return; }
    if (v !== k.c.titulo) silencioso(enviar('cartao-titulo', { id: k.c.id, titulo: v }));
  });
  modal.addEventListener('submit', function (e) {
    e.preventDefault();
    e.stopPropagation();
    var f = e.target;
    if (f.dataset.mForm === 'check') {
      var inp = document.getElementById('org-m-check-novo');
      if (!inp.value.trim()) return;
      silencioso(enviar('check-criar', { id: aberto, texto: inp.value }).then(function () {
        var n = document.getElementById('org-m-check-novo'); if (n) { n.value = ''; n.focus(); }
      }));
    } else if (f.dataset.mForm === 'comentario') {
      var t = document.getElementById('org-m-coment');
      if (!t.value.trim()) return;
      silencioso(enviar('comentario-criar', { id: aberto, texto: t.value }).then(function () {
        var n = document.getElementById('org-m-coment'); if (n) { n.value = ''; n.dispatchEvent(new Event('input', { bubbles: true })); }
      }));
    }
  }, true);

  // ---------- Arquivados ----------
  function carregarArquivados() {
    var alvo = document.getElementById('org-arq-conteudo');
    fetch('/organizacao/arquivados', { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) throw new Error(j.erro);
        if (!j.listas.length && !j.cartoes.length) { alvo.innerHTML = '<p class="vazio pequeno">Nada arquivado.</p>'; return; }
        var linha = function (tipo, x, sub) {
          return '<li class="org-arq-item"><span class="org-arq-cor" style="background:' + esc(x.cor || 'var(--divisor)') + '" aria-hidden="true"></span>'
            + '<div><strong>' + esc(x.titulo) + '</strong><small>' + esc(sub) + '</small></div>'
            + '<button type="button" class="botao-texto" data-arq="' + tipo + '-restaurar" data-id="' + x.id + '">' + icone('unarchive') + 'Restaurar</button>'
            + '<button type="button" class="botao-texto perigo" data-arq="' + tipo + '-excluir" data-id="' + x.id + '" data-titulo="' + esc(x.titulo) + '">' + icone('delete') + 'Excluir</button></li>';
        };
        alvo.innerHTML = (j.cartoes.length ? '<h3 class="gaveta-sub">Cartões</h3><ul class="org-arq-lista">' + j.cartoes.map(function (c) {
          return linha('cartao', c, 'Na lista ' + c.lista_titulo + ' · arquivado ' + relativo(c.arquivado_em));
        }).join('') + '</ul>' : '')
          + (j.listas.length ? '<h3 class="gaveta-sub">Listas</h3><ul class="org-arq-lista">' + j.listas.map(function (l) {
            return linha('lista', l, l.qtd_cartoes + ' cartão(ões) · arquivada ' + relativo(l.arquivada_em));
          }).join('') + '</ul>' : '');
      })
      .catch(function () { alvo.innerHTML = '<p class="aviso erro">Não foi possível carregar os arquivados.</p>'; });
  }
  document.getElementById('org-abrir-arquivados').addEventListener('click', function () {
    document.getElementById('org-arq-conteudo').innerHTML = '<p class="dica">Carregando…</p>';
    if (typeof gavArq.showModal === 'function') gavArq.showModal(); else gavArq.setAttribute('open', '');
    carregarArquivados();
  });
  gavArq.addEventListener('click', function (e) {
    if (e.target === gavArq || e.target.closest('[data-fechar-arquivados]')) { gavArq.close(); return; }
    var b = e.target.closest('[data-arq]');
    if (!b) return;
    var acao = b.dataset.arq;
    if (/excluir$/.test(acao) && !window.confirm('Excluir "' + b.dataset.titulo + '" de vez? Não dá para desfazer.')) return;
    b.classList.add('carregando-botao');
    silencioso(enviar(acao, { id: b.dataset.id }).then(carregarArquivados));
  });

  desenhar();
  // Link das notificações: abre o cartão (ou avisa, se não está mais disponível)
  if (D.abrir) {
    if (acharCartao(D.abrir)) abrirModal(D.abrir);
    else window.addEventListener('load', function () { aviso('Este cartão não está mais no seu quadro nem compartilhado com você.', 'alerta'); });
  }
})();
