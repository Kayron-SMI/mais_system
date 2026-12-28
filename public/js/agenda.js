// Agenda: escolher um dia mostra os compromissos dele ao lado (sem recarregar); clicar num compromisso abre o detalhe.
// Criar, editar, excluir e sair são formulários comuns (a página volta no dia do compromisso).
(function () {
  var dadosEl = document.getElementById('agenda-dados');
  if (!dadosEl) return;
  var D = JSON.parse(dadosEl.textContent);
  var ver = document.getElementById('dlg-agenda-ver');
  var dlgForm = document.getElementById('dlg-agenda-form');
  var form = document.getElementById('form-agenda');
  var el = form.elements;
  var campoConvidados = form.querySelector('[data-campo-seletor]');
  var dia = D.dia;
  var aberto = null;

  var todos = {};
  D.eventos.concat(D.proximos, D.aberto ? [D.aberto] : []).forEach(function (e) { todos[e.id] = e; });

  function criar(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  function abrir(d) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }
  function dataLocal(iso) { var p = iso.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }

  // ---------- Listas ao lado ----------
  function item(e, comData) {
    var b = criar('button', 'agenda-item' + (e.meu ? '' : ' convite') + (e.passou ? ' passou' : ''));
    b.type = 'button';
    b.dataset.evento = e.id;
    var h = e.dia_inteiro ? 'Dia inteiro' : e.inicio.slice(11) + ' às ' + e.fim.slice(11);
    b.appendChild(criar('small', '', comData ? e.quando : h));
    b.appendChild(criar('strong', '', e.titulo));
    var extra = [e.local, e.meu ? (e.convidados.length ? 'com ' + e.convidados.length + (e.convidados.length > 1 ? ' convidados' : ' convidado') : '') : 'convite de ' + e.dono_nome].filter(Boolean).join(' · ');
    if (extra) b.appendChild(criar('span', '', extra));
    return b;
  }
  function listar(alvo, lista, comData, vazio) {
    alvo.textContent = '';
    if (!lista.length) { alvo.appendChild(criar('p', 'vazio pequeno', vazio)); return; }
    lista.forEach(function (e) { alvo.appendChild(item(e, comData)); });
  }
  function escolherDia(d) {
    dia = d;
    document.querySelectorAll('.agenda-dia').forEach(function (c) {
      var sim = c.dataset.dia === d;
      c.classList.toggle('escolhido', sim);
      var a = c.querySelector('.agenda-num');
      if (sim) a.setAttribute('aria-current', 'date'); else a.removeAttribute('aria-current');
    });
    var nome = dataLocal(d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    document.getElementById('agenda-dia-nome').textContent = (d === D.hoje ? 'Hoje, ' : '') + (d === D.hoje ? nome : nome.charAt(0).toUpperCase() + nome.slice(1));
    listar(document.getElementById('agenda-dia-lista'), D.eventos.filter(function (e) { return e.inicio.slice(0, 10) <= d && e.ultimo.slice(0, 10) >= d; }), false, 'Nada marcado neste dia.');
  }

  // ---------- Detalhe ----------
  function rotuloAvisos(lista) {
    return D.avisos.filter(function (a) { return lista.indexOf(a[0]) >= 0; }).map(function (a) { return a[1]; }).join(', ');
  }
  function mostrar(e) {
    aberto = e;
    var valores = { titulo: e.titulo, quando: e.quando, local: e.local, descricao: e.descricao, dono: e.meu ? '' : e.dono_nome,
      convidados: e.convidados.map(function (c) { return c.nome; }).join(', '), avisos: rotuloAvisos(e.avisos) || 'Sem aviso' };
    Object.keys(valores).forEach(function (k) {
      var x = ver.querySelector('[data-ver="' + k + '"]');
      x.textContent = valores[k] || '';
      if (k === 'titulo') return;
      x.hidden = !valores[k];
      x.previousElementSibling.hidden = !valores[k];
    });
    ver.querySelector('[data-agenda-editar]').hidden = !e.meu;
    var fExcluir = ver.querySelector('[data-agenda-excluir]');
    var fSair = ver.querySelector('[data-agenda-sair]');
    fExcluir.hidden = !e.meu; fExcluir.action = '/agenda/' + e.id + '/excluir';
    fSair.hidden = e.meu; fSair.action = '/agenda/' + e.id + '/sair';
    if (!ver.open) abrir(ver);
  }

  // ---------- Formulário ----------
  function horas() {
    var inteiro = el.dia_inteiro.checked;
    form.querySelectorAll('[data-hora]').forEach(function (l) { l.hidden = inteiro; l.querySelector('input').disabled = inteiro; });
    conferir();
  }
  function conferir() {
    var inteiro = el.dia_inteiro.checked;
    var i = el.data_inicio.value + (inteiro ? '' : 'T' + el.hora_inicio.value);
    var f = el.data_fim.value + (inteiro ? '' : 'T' + el.hora_fim.value);
    var completo = el.data_inicio.value && el.data_fim.value && (inteiro || (el.hora_inicio.value && el.hora_fim.value));
    var ruim = completo && (inteiro ? f < i : f <= i);
    el.data_fim.setCustomValidity(ruim ? 'O fim precisa ser depois do início.' : '');
  }
  // Mudou o início: o fim acompanha, com a mesma duração
  var antes = null;
  function ms(d, h) { return Date.parse(d + 'T' + (h || '00:00') + ':00Z'); }
  function guardar() { antes = ms(el.data_inicio.value, el.hora_inicio.value); }
  function acompanhar() {
    var novo = ms(el.data_inicio.value, el.hora_inicio.value);
    var fim = ms(el.data_fim.value, el.hora_fim.value);
    if (!isNaN(novo) && !isNaN(fim) && antes !== null && !isNaN(antes)) {
      var iso = new Date(fim + novo - antes).toISOString();
      el.data_fim.value = iso.slice(0, 10);
      if (el.hora_fim.value) el.hora_fim.value = iso.slice(11, 16);
    }
    if (!isNaN(novo)) antes = novo;
    conferir();
  }
  function abrirForm(e) {
    form.action = e ? '/agenda/' + e.id : '/agenda';
    form.querySelector('[data-form-titulo]').textContent = e ? 'Editar compromisso' : 'Novo compromisso';
    var h = new Date();
    var ini = String(Math.min(h.getHours() + 1, 22)).padStart(2, '0') + ':00';
    var fim = String(Math.min(h.getHours() + 2, 23)).padStart(2, '0') + ':00';
    el.titulo.value = e ? e.titulo : '';
    el.local.value = (e && e.local) || '';
    el.descricao.value = (e && e.descricao) || '';
    el.dia_inteiro.checked = !!e && e.dia_inteiro;
    el.data_inicio.value = e ? e.inicio.slice(0, 10) : dia;
    // Dia inteiro: no banco o fim é a meia-noite seguinte; na tela, o último dia
    el.data_fim.value = e ? (e.dia_inteiro ? e.ultimo : e.fim).slice(0, 10) : dia;
    el.hora_inicio.value = e && !e.dia_inteiro ? e.inicio.slice(11) : ini;
    el.hora_fim.value = e && !e.dia_inteiro ? e.fim.slice(11) : fim;
    var marcados = e ? e.avisos : [15];
    form.querySelectorAll('[name=avisos]').forEach(function (c) { c.checked = marcados.indexOf(Number(c.value)) >= 0; });
    // Convidado que não está mais na lista (ex.: desativado) continua no compromisso, com o nome dele
    campoConvidados._seletor.definir(e ? e.convidados.map(function (c) { return c.id; }) : [], false);
    if (e) e.convidados.forEach(function (c) { var chip = campoConvidados.querySelector('[data-id="' + c.id + '"]'); if (chip) { chip.dataset.rotulo = c.nome; chip.querySelector('span:not(.material-symbols-outlined)').textContent = c.nome; } });
    guardar();
    horas();
    if (ver.open) ver.close();
    abrir(dlgForm);
    el.titulo.focus();
  }

  // ---------- Eventos ----------
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-evento]');
    if (b && todos[b.dataset.evento]) return mostrar(todos[b.dataset.evento]);
    var cel = ev.target.closest('.agenda-dia');
    if (cel && !ev.ctrlKey && !ev.metaKey) { ev.preventDefault(); escolherDia(cel.dataset.dia); }
  });
  document.getElementById('agenda-novo').addEventListener('click', function () { abrirForm(null); });
  ver.querySelector('[data-agenda-editar]').addEventListener('click', function () { abrirForm(aberto); });
  [ver, dlgForm].forEach(function (d) {
    d.addEventListener('click', function (ev) { if (ev.target.closest('[data-fechar-agenda]') || (ev.target === d && d === ver)) d.close(); });
  });
  el.dia_inteiro.addEventListener('change', horas);
  el.data_inicio.addEventListener('change', acompanhar);
  el.hora_inicio.addEventListener('change', acompanhar);
  el.data_fim.addEventListener('change', conferir);
  el.hora_fim.addEventListener('change', conferir);

  escolherDia(dia);
  listar(document.getElementById('agenda-proximos'), D.proximos, true, 'Nenhum compromisso marcado.');
  if (D.aberto) mostrar(D.aberto);
})();
