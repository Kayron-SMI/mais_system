// Verificação rápida sem banco: carrega todos os módulos e renderiza todas as telas com dados de exemplo.
// Uso: npm run check
const path = require('path');
const ejs = require('ejs');
const helpers = require('../src/helpers');

require('../src/app'); // garante que todas as rotas e serviços carregam sem erro

const VIEWS = path.join(__dirname, '..', 'views');
const usuario = { id: 1, funcoes: Object.keys(helpers.FUNCOES), perfil_id: 3, perfil_nome: 'Administrador', nome: 'Admin', email: 'a@x.com', cpf: '52998224725', perfil: 'admin', equipe_principal_id: 1, equipe_principal_nome: 'Sistemas (T.I)', equipe_id: 1, equipe_nome: 'Sistemas (T.I)',
  membro_equipes: [{ id: 1, nome: 'Sistemas (T.I)', recebe: true }, { id: 5, nome: 'Gerência', recebe: false }], equipes: [{ id: 1, nome: 'Sistemas (T.I)', recebe: true }], equipes_ids: [1],
  supervisiona: [{ id: 5, nome: 'Gerência' }], supervisiona_ids: [5], supervisiona_nomes: ['Gerência'] };
const demanda = {
  equipe_id: 1, equipe_nome: 'Sistemas (T.I)', solicitante_cpf: '52998224725', responsavel_cpf: null,
  id: 7, titulo: 'Ajuste no relatório', descricao: 'Texto\ncom quebra', solicitante_id: 2, solicitante_nome: 'Bruna',
  solicitante_equipe: 'Comercial', solicitante_equipe_id: 5, responsavel_id: null, responsavel_nome: null, status_id: 1, status_nome: 'Recebida',
  categoria_id: 1, categoria_nome: 'Voalle', subcategoria_id: 2, subcategoria_nome: 'Problemas na Voalle', item_id: 3, item_nome: 'Sistema indisponível', peso: 3, prazo: '2020-01-01',
  encerrada: false, criada_em: new Date(), concluida_em: null, precisa_voalle: true,
  voalle_protocolo: '12345', voalle_enviado_em: new Date(), voalle_status_integracao: 'enviado',
};
const tipos = [{ id: 1, nome: 'Recebida', ordem: 1, encerra: false, ativo: true }, { id: 6, nome: 'Concluída', ordem: 6, encerra: true, ativo: true }];
const categorias = [{ id: 1, nome: 'Voalle', ativo: true, subcategorias: [{ id: 2, nome: 'Problemas na Voalle', categoria_pai_id: 1, ativo: true, itens: [{ id: 3, nome: 'Sistema indisponível', categoria_pai_id: 2, ativo: true, voalle_matriz_codigo: 'M1' }] }] }];
const equipe = [{ id: 1, nome: 'Jeff' }, { id: 3, nome: 'Vann' }];
const eventos = [
  { tipo: 'abertura', texto: 'Demanda aberta.', autor_nome: 'Bruna', criado_em: new Date(), interno: false, anexos: [{ id: 3, nome_original: 'c.png', legenda: 'Tela inicial' }] },
  { tipo: 'transferencia', texto: 'Transferida de Marketing para Sistemas (T.I) · Responsável: Vann\nMotivo', autor_nome: 'Jeff', criado_em: new Date(), interno: false, anexos: [] },
  { tipo: 'apontamento', texto: 'Interno', autor_nome: 'Jeff', criado_em: new Date(), interno: true, anexos: [{ id: 1, nome_original: 'a.png', legenda: 'Print do erro' }, { id: 2, nome_original: 'b.png', legenda: null }] },
];

const notifs = [{ id: 1, demanda_id: 7, tipo: 'comentario', titulo: 'Novo comentário de Jeff em #7', texto: 'Olá', lida: false, criada_em: new Date() }, { id: 2, demanda_id: 7, tipo: 'abertura', titulo: 'Nova demanda #7', texto: null, lida: true, criada_em: new Date() }, { id: 3, demanda_id: 7, tipo: 'transferencia', titulo: 'Demanda #7 transferida para você', texto: 'Motivo', lida: false, criada_em: new Date() }];
const base = { ...helpers, notifQtd: 1, notifRecentes: [notifs[0]], usuario, flash: { tipo: 'ok', msg: 'Teste' }, csrfToken: 'x', caminho: '/', voalleAtiva: true };
// Formulários
const camposForm = [
  { id: 'c0000000001', tipo: 'secao', titulo: 'Sobre você', descricao: 'Texto' },
  { id: 'c0000000002', tipo: 'curta', titulo: 'Nome', descricao: '', obrigatorio: true },
  { id: 'c0000000003', tipo: 'multipla', titulo: 'Setor', descricao: 'Escolha', obrigatorio: false, opcoes: ['TI', 'RH'] },
  { id: 'c0000000004', tipo: 'caixas', titulo: 'Usa', descricao: '', obrigatorio: false, opcoes: ['A', 'B'] },
  { id: 'c0000000005', tipo: 'lista', titulo: 'Cidade', descricao: '', obrigatorio: false, opcoes: ['X', 'Y'] },
  { id: 'c0000000006', tipo: 'escala', titulo: 'Nota', descricao: '', obrigatorio: true, min: 1, max: 5, rotuloMin: 'Ruim', rotuloMax: 'Ótimo' },
  { id: 'c0000000007', tipo: 'numero', titulo: 'Idade', descricao: '', obrigatorio: false },
  { id: 'c0000000008', tipo: 'email', titulo: 'E-mail', descricao: '', obrigatorio: false },
  { id: 'c0000000009', tipo: 'data', titulo: 'Data', descricao: '', obrigatorio: false },
  { id: 'c0000000010', tipo: 'hora', titulo: 'Hora', descricao: '', obrigatorio: false },
  { id: 'c0000000011', tipo: 'paragrafo', titulo: 'Obs', descricao: '', obrigatorio: false },
  { id: 'c0000000012', tipo: 'imagem', titulo: 'Mapa', descricao: '', imagemId: 3 },
  { id: 'c0000000013', tipo: 'nota', titulo: 'Prazo de entrega', descricao: '', obrigatorio: true, topico: 'Eficiência' },
  { id: 'c0000000014', tipo: 'nota', titulo: 'Comunicação', descricao: '', obrigatorio: false, rotulos: ['Péssima', 'Ruim', 'Ok', 'Boa', 'Ótima'] },
];
const formulario = { id: 5, titulo: 'Pesquisa', descricao: 'Desc', token: 'abcdefghijklmnop', campos: camposForm, exige_login: true, uma_resposta: true, aceitando: true, mensagem_final: 'Valeu', banner_id: 2, dono_id: 1, dono_nome: 'Admin', sou_dono: true, atualizado_em: new Date(), criado_em: new Date(), pesquisa_atual: 1, pesquisa_iniciada_em: null, concluido_em: null };
const Fsvc = require('../src/services/formularios');
const respForm = [{ id: 1, criada_em: new Date(), usuario_nome: 'Bruna', usuario_email: 'b@x.com', respostas: { c0000000002: 'Ana', c0000000003: 'TI', c0000000004: ['A', 'B'], c0000000006: 4, c0000000007: 30, c0000000009: '2026-12-01', c0000000013: 4 } }, { id: 2, criada_em: new Date(), respostas: { c0000000013: 5, c0000000014: 2 } }];
// Pesquisa vista (Respostas/Resumo): padrão = a atual, aberta
const selPesq = { pesquisas: [{ numero: 1, iniciada_em: new Date(), concluida_em: null }], pesquisa: { numero: 1, iniciada_em: new Date(), concluida_em: null, atual: true, editavel: true } };
const baseForm = { titulo: 'Pesquisa', f: formulario, link: 'http://x/f/abc', qtdRespostas: 1, qtdVista: 1, ...selPesq };
// Evolução: três pesquisas concluídas (a 2ª sem o tópico, uma pergunta que saiu) e resultado fotografado de verdade
const fotoEv = (notas) => Fsvc.fotografar(camposForm, notas.map((n) => ({ respostas: { c0000000013: n[0], c0000000014: n[1] } })));
const pesqEv = [
  { numero: 1, iniciada_em: new Date('2026-10-01'), concluida_em: new Date('2026-10-31'), respostas: 2, concluida_por_nome: 'Admin', resultado: fotoEv([[3, 2], [4, 3]]) },
  { numero: 2, iniciada_em: new Date('2026-11-01'), concluida_em: new Date('2026-11-30'), respostas: 1, concluida_por_nome: null, resultado: { ...fotoEv([[4, 4]]), topicos: [] } },
  { numero: 3, iniciada_em: new Date('2026-12-01'), concluida_em: new Date('2026-12-18'), respostas: 3, concluida_por_nome: 'Bruna <b>', resultado: fotoEv([[5, 4], [4, 5], [5, null]]) },
];
const svgEv = (ev) => require('../src/services/graficos').linhas(ev.serie.map((x) => ({ rotulo: 'P' + x.numero, valor: x.valor, numero: x.numero })), [{ chave: 'valor', nome: ev.verNome || '', classe: 's1' }], 'x', { topo: ev.escala, passo: 1, formato: (v) => v.toFixed(2) });
const casos = {
  'formularios/lista': { titulo: 'Formulários', formularios: [{ ...formulario, qtd_respostas: 3, ultima_resposta: new Date() }, { ...formulario, id: 6, sou_dono: false, aceitando: false, exige_login: false, qtd_respostas: 0, ultima_resposta: null }], links: { 5: 'http://x/f/a', 6: 'http://x/f/b' } },
  'formularios/lista-vazia': { view: 'formularios/lista', titulo: 'Formulários', formularios: [], links: {} },
  'formularios/editor': { ...baseForm, aba: 'perguntas', tipos: Fsvc.TIPOS, limites: Fsvc.LIMITES },
  'formularios/respostas': { ...baseForm, aba: 'respostas', respostas: respForm, perguntas: camposForm.filter((c) => Fsvc.TIPOS[c.tipo].resposta), pagina: 1, paginas: 2, porPagina: 50, textoResposta: Fsvc.textoResposta },
  'formularios/respostas-vazia': { view: 'formularios/respostas', ...baseForm, qtdRespostas: 0, qtdVista: 0, aba: 'respostas', respostas: [], perguntas: [], pagina: 1, paginas: 1, porPagina: 50, textoResposta: Fsvc.textoResposta },
  'formularios/resumo': { ...baseForm, aba: 'resumo', indicadores: { total: 1, semana: 1, primeira: new Date(), ultima: new Date() }, serie: [{ rotulo: '01/12', respostas: 1 }], svgDias: '<svg></svg>', resumo: Fsvc.resumir(camposForm, respForm), notas: Fsvc.resumirNotas(Fsvc.resumir(camposForm, respForm)) },
  'formularios/resumo-faixas-diferentes': (() => { const cs = [...camposForm, { id: 'c0000000015', tipo: 'nota', titulo: 'Recomendaria (1 a 10)', descricao: '', obrigatorio: false, rotulos: ['Nunca', '', '', '', '', '', '', '', '', 'Com certeza'] }]; const rs = [...respForm, { id: 3, criada_em: new Date(), respostas: { c0000000015: 9 } }]; const resumo = Fsvc.resumir(cs, rs); return { view: 'formularios/resumo', ...baseForm, aba: 'resumo', indicadores: { total: 3, semana: 3, primeira: new Date(), ultima: new Date() }, serie: [], svgDias: '<svg></svg>', resumo, notas: Fsvc.resumirNotas(resumo) }; })(),
  'formulario-publico-nota-10': { view: 'formulario-publico', titulo: 'P', usuario: null, respondente: null, f: { ...formulario, exige_login: false, banner_id: null, campos: [{ id: 'c0000000015', tipo: 'nota', titulo: 'Recomendaria', descricao: '', obrigatorio: true, rotulos: ['Nunca', '', '', '', '', '', '', '', '', 'Com certeza'] }] }, valores: { c_c0000000015: '9' }, erros: {}, situacao: 'aberto', tipos: Fsvc.TIPOS },
  'formularios/resumo-topicos': (() => { const cs = [{ id: 'c0000000003', tipo: 'multipla', titulo: 'Departamento', descricao: '', obrigatorio: false, opcoes: ['TI', '<b>"RH"</b>'] }, { id: 'c0000000013', tipo: 'nota', titulo: 'Qualidade', descricao: '', obrigatorio: true, topico: 'Qualidade <das> "entregas"' }, { id: 'c0000000014', tipo: 'nota', titulo: 'Prazo', descricao: '', obrigatorio: false, topico: 'Eficiência' }, { id: 'c0000000015', tipo: 'nota', titulo: 'Recomendaria', descricao: '', obrigatorio: false, topico: 'eficiência', rotulos: ['', '', '', '', '', '', '', '', '', ''] }]; const rs = [{ id: 1, criada_em: new Date(), usuario_equipe: 'Sistemas', respostas: { c0000000003: 'TI', c0000000013: 5, c0000000014: 4, c0000000015: 9 } }, { id: 2, criada_em: new Date(), respostas: { c0000000003: '<b>"RH"</b>', c0000000013: 2 } }, { id: 3, criada_em: new Date(), respostas: { c0000000013: 3 } }]; const resumo = Fsvc.resumir(cs, rs); return { view: 'formularios/resumo', ...baseForm, f: { ...formulario, campos: cs }, aba: 'resumo', indicadores: { total: 3, semana: 3, primeira: new Date(), ultima: new Date() }, serie: [], svgDias: '<svg></svg>', resumo, notas: Fsvc.resumirNotas(resumo), topicos: Fsvc.resumirTopicos(cs, rs, { separar: 'c0000000003', exigeLogin: true }) }; })(),
  'formularios/resumo-topicos-equipe': (() => { const cs = [{ id: 'c0000000013', tipo: 'nota', titulo: 'Qualidade', descricao: '', obrigatorio: true, topico: 'Qualidade' }]; const rs = [{ id: 1, criada_em: new Date(), usuario_equipe: 'Sistemas', respostas: { c0000000013: 5 } }, { id: 2, criada_em: new Date(), respostas: {} }]; const resumo = Fsvc.resumir(cs, rs); return { view: 'formularios/resumo', ...baseForm, f: { ...formulario, campos: cs }, aba: 'resumo', indicadores: { total: 2, semana: 2, primeira: new Date(), ultima: new Date() }, serie: [], svgDias: '<svg></svg>', resumo, notas: Fsvc.resumirNotas(resumo), topicos: Fsvc.resumirTopicos(cs, rs, { separar: 'equipe', exigeLogin: true }) }; })(),
  'formularios/resumo-sem-notas': { view: 'formularios/resumo', ...baseForm, aba: 'resumo', indicadores: { total: 0, semana: 0, primeira: null, ultima: null }, serie: [], svgDias: '<svg></svg>', resumo: Fsvc.resumir(camposForm.filter((c) => c.tipo !== 'nota'), []), notas: null },
  'formularios/resumo-notas-vazias': { view: 'formularios/resumo', ...baseForm, aba: 'resumo', indicadores: { total: 0, semana: 0, primeira: null, ultima: null }, serie: [], svgDias: '<svg></svg>', resumo: Fsvc.resumir(camposForm, []), notas: Fsvc.resumirNotas(Fsvc.resumir(camposForm, [])) },
  'formularios/configuracoes': { ...baseForm, aba: 'configuracoes', compartilhados: [{ id: 2, nome: 'Bruna', email: 'b@x.com' }], candidatos: [{ id: 3, nome: 'Jeff' }], funcao: { rotulo: 'Formulários' } },
  'formularios/configuracoes-compartilhado': { view: 'formularios/configuracoes', ...baseForm, f: { ...formulario, sou_dono: false }, aba: 'configuracoes', compartilhados: [], candidatos: [], funcao: { rotulo: 'Formulários' } },
  'formulario-publico': { titulo: 'Pesquisa', usuario: null, respondente: usuario, mainClasse: 'pagina-formulario', f: formulario, valores: { c_c0000000002: 'Ana', c_c0000000004: ['A'] }, erros: { c0000000006: 'Esta pergunta é obrigatória.' }, erroGeral: 'Confira', situacao: 'aberto', tipos: Fsvc.TIPOS },
  'formulario-publico-anonimo': { view: 'formulario-publico', titulo: 'P', usuario: null, respondente: null, f: { ...formulario, exige_login: false, banner_id: null }, valores: {}, erros: {}, situacao: 'aberto', tipos: Fsvc.TIPOS },
  'formulario-publico-enviado': { view: 'formulario-publico', titulo: 'P', usuario: null, f: formulario, valores: {}, erros: {}, situacao: 'enviado', podeOutra: true, tipos: Fsvc.TIPOS },
  'formulario-publico-encerrado': { view: 'formulario-publico', titulo: 'P', usuario: null, f: formulario, valores: {}, erros: {}, situacao: 'encerrado', tipos: Fsvc.TIPOS },
  'formulario-publico-respondido': { view: 'formulario-publico', titulo: 'P', usuario: null, f: formulario, valores: {}, erros: {}, situacao: 'respondido', tipos: Fsvc.TIPOS },
  // Pesquisas: atual concluída (cabeçalho com Reabrir, resumo e respostas só leitura), pesquisa antiga e a Evolução
  'formularios/resumo-concluida': { view: 'formularios/resumo', ...baseForm, f: { ...formulario, concluido_em: new Date(), aceitando: false, pesquisa_atual: 2 }, pesquisas: [{ numero: 1, concluida_em: new Date() }, { numero: 2, concluida_em: new Date() }], pesquisa: { numero: 2, concluida_em: new Date(), atual: true, editavel: false }, aba: 'resumo', indicadores: { total: 2, semana: 0, primeira: new Date(), ultima: new Date() }, serie: [], svgDias: '<svg></svg>', resumo: Fsvc.resumir(camposForm, respForm), notas: Fsvc.resumirNotas(Fsvc.resumir(camposForm, respForm)), topicos: Fsvc.resumirTopicos(camposForm, respForm) },
  'formularios/respostas-pesquisa-antiga': { view: 'formularios/respostas', ...baseForm, f: { ...formulario, pesquisa_atual: 3 }, qtdVista: 2, pesquisas: [{ numero: 1, concluida_em: new Date() }, { numero: 2, concluida_em: new Date() }, { numero: 3, concluida_em: null }], pesquisa: { numero: 1, concluida_em: new Date(), atual: false, editavel: false }, aba: 'respostas', respostas: respForm, perguntas: camposForm.filter((c) => Fsvc.TIPOS[c.tipo].resposta), pagina: 1, paginas: 2, porPagina: 50, textoResposta: Fsvc.textoResposta },
  'formularios/respostas-pesquisa-nova-vazia': { view: 'formularios/respostas', ...baseForm, f: { ...formulario, pesquisa_atual: 2 }, qtdRespostas: 0, qtdVista: 0, pesquisas: [{ numero: 1, concluida_em: new Date() }, { numero: 2, concluida_em: null }], pesquisa: { numero: 2, concluida_em: null, atual: true, editavel: true }, aba: 'respostas', respostas: [], perguntas: [], pagina: 1, paginas: 1, porPagina: 50, textoResposta: Fsvc.textoResposta },
  'formularios/configuracoes-concluido': { view: 'formularios/configuracoes', ...baseForm, f: { ...formulario, concluido_em: new Date(), aceitando: false }, aba: 'configuracoes', compartilhados: [], candidatos: [], funcao: { rotulo: 'Formulários' } },
  'formularios/evolucao': (() => { const ev = Fsvc.montarEvolucao(pesqEv, { ver: 't:eficiência' }); return { ...baseForm, aba: 'evolucao', pesquisas: pesqEv, ev, svgLinha: svgEv(ev), svgRespostas: '<svg></svg>' }; })(),
  'formularios/evolucao-comparar': (() => { const ev = Fsvc.montarEvolucao(pesqEv, { ver: 'p:c0000000014', a: 3, b: 1 }); return { view: 'formularios/evolucao', ...baseForm, f: { ...formulario, concluido_em: new Date() }, aba: 'evolucao', pesquisas: pesqEv, ev, svgLinha: svgEv(ev), svgRespostas: '<svg></svg>' }; })(),
  'formularios/evolucao-uma': (() => { const ev = Fsvc.montarEvolucao(pesqEv.slice(0, 1)); return { view: 'formularios/evolucao', ...baseForm, aba: 'evolucao', pesquisas: pesqEv.slice(0, 1), ev, svgLinha: svgEv(ev), svgRespostas: '<svg></svg>' }; })(),
  'formularios/evolucao-sem-notas': (() => { const ps = [{ ...pesqEv[0], resultado: Fsvc.fotografar([camposForm[1]], [{ respostas: { c0000000002: 'x' } }]) }]; const ev = Fsvc.montarEvolucao(ps); return { view: 'formularios/evolucao', ...baseForm, aba: 'evolucao', pesquisas: ps, ev, svgLinha: '', svgRespostas: '<svg></svg>' }; })(),
  'formularios/evolucao-vazia': { view: 'formularios/evolucao', ...baseForm, aba: 'evolucao', pesquisas: [], ev: Fsvc.montarEvolucao([]), svgLinha: '', svgRespostas: '' },
  'formulario-publico-inexistente': { view: 'formulario-publico', titulo: 'P', usuario: null, f: null, valores: {}, erros: {}, situacao: 'inexistente', tipos: Fsvc.TIPOS },
  login: { usuario: null, flash: null, titulo: 'Entrar', mainClasse: 'acesso', erro: 'Erro', email: '', voltar: '/', restaurado: true },
  'login-limpo': { view: 'login', usuario: null, flash: null, titulo: 'Entrar', mainClasse: 'acesso', erro: null, email: '', voltar: '/' },
  // Pedido de cadastro (público): formulário com erro e perfil que atende, vazio, e enviado
  cadastro: { usuario: null, flash: null, titulo: 'Cadastrar', mainClasse: 'acesso', erro: 'CPF inválido.', enviado: false, equipes: [{ id: 1, nome: 'Sistemas (T.I)', recebe_chamados: true }, { id: 5, nome: 'Comercial', recebe_chamados: false }], perfisAcesso: [{ id: 1, nome: 'Solicitante', descricao: 'Abre chamados', funcoes: ['chamados'] }, { id: 2, nome: 'Atendente', descricao: null, funcoes: ['atendimento'] }], valores: { nome: 'Ana', email: 'a@x.com', cpf: '52998224725', perfilId: 2, equipeId: 1 } },
  'cadastro-vazio': { view: 'cadastro', usuario: null, flash: null, titulo: 'Cadastrar', mainClasse: 'acesso', erro: null, enviado: false, equipes: [], perfisAcesso: [], valores: {} },
  'cadastro-enviado': { view: 'cadastro', usuario: null, flash: null, titulo: 'Cadastro enviado', mainClasse: 'acesso', erro: null, enviado: true, equipes: [], perfisAcesso: [], valores: { email: 'a@x.com' } },
  erro: { titulo: 'Erro', mensagem: 'Msg' },
  conta: { titulo: 'Conta' },
  'demanda-nova': { titulo: 'Nova', erro: null, atendentes: { 1: [{ id: 3, nome: 'Vann' }], 2: [{ id: 4, nome: 'Lia' }] }, valores: { modo: 'atendimento', solicitante_id: 'externo', solicitante_nome: 'Fulano', solicitante_equipe_id: 5, enviar_voalle: false }, equipes: [{ id: 1, nome: 'Sistemas (T.I)' }, { id: 2, nome: 'Marketing' }], pessoas: [{ id: 2, nome: 'Bruna', equipe_id: 5 }], equipesSol: [{ id: 5, nome: 'Comercial', voalle_abertura_automatica: true }, { id: 3, nome: 'Financeiro', voalle_abertura_automatica: false }] },
  minhas: { titulo: 'Minhas', demandas: [demanda], filtros: { status: 'todas', q: '' } },
  // Abrir chamado encaminhando para alguém da equipe; e o topo de quem atende em duas equipes
  'demanda-nova-encaminhar': { view: 'demanda-nova', titulo: 'Nova', erro: 'Essa pessoa não atende', atendentes: { 1: [{ id: 3, nome: 'Vann' }] }, valores: { modo: 'pedido', equipe_id: 1, responsavel_id: 3, enviar_voalle: true }, equipes: [{ id: 1, nome: 'Sistemas (T.I)' }, { id: 2, nome: 'Marketing' }], pessoas: [], equipesSol: [],
    usuario: { ...usuario, equipes: [{ id: 1, nome: 'Sistemas (T.I)' }, { id: 2, nome: 'Marketing' }], equipes_ids: [1, 2] } },
  // Atende em mais de uma equipe: registrar um atendimento pergunta em qual equipe
  'demanda-nova-varias-equipes': { view: 'demanda-nova', titulo: 'Nova', erro: null, atendentes: {}, valores: { modo: 'atendimento', equipe_atendimento: 2, solicitante_id: 'nenhum', enviar_voalle: true }, equipes: [{ id: 1, nome: 'Sistemas (T.I)' }, { id: 2, nome: 'Marketing' }], pessoas: [], equipesSol: [],
    usuario: { ...usuario, equipes: [{ id: 1, nome: 'Sistemas (T.I)' }, { id: 2, nome: 'Marketing' }], equipes_ids: [1, 2] } },
  // Supervisor (sem Ver todas as demandas) acompanhando uma demanda aberta por alguém da equipe dele
  'demanda-supervisor': { view: 'demanda', faltaEnvio: null, titulo: 'Demanda', demanda, eventos: eventos.filter((e) => !e.interno), equipe: [], tipos: [], categorias: [], atende: false, acompanha: true, internos: false, pessoas: [], equipesSol: [], usuario: { ...usuario, id: 9, funcoes: ['chamados'], equipe_id: null, equipes: [], supervisiona_ids: [5] } },
  // Transferência: a equipe (opção no Novo andamento) e o supervisor da equipe que recebeu (só a transferência)
  'demanda-transferir': { view: 'demanda', faltaEnvio: null, titulo: 'Demanda', demanda: { ...demanda, responsavel_id: 3 }, eventos, equipe, tipos, categorias, atende: true, pessoas: [], equipesSol: [],
    transfere: true, equipesTransf: [{ id: 1, nome: 'Sistemas (T.I)' }, { id: 2, nome: 'Marketing <b>' }], atendentes: { 1: [{ id: 3, nome: 'Vann' }], 2: [{ id: 4, nome: 'Lia' }] } },
  'demanda-supervisor-transferir': { view: 'demanda', faltaEnvio: null, titulo: 'Demanda', demanda, eventos: eventos.filter((e) => !e.interno), equipe: [], tipos: [], categorias: [], atende: false, acompanha: true, internos: false, pessoas: [], equipesSol: [],
    transfere: true, equipesTransf: [{ id: 1, nome: 'Sistemas (T.I)' }, { id: 2, nome: 'Marketing' }], atendentes: { 1: [{ id: 3, nome: 'Vann' }] },
    usuario: { ...usuario, id: 9, funcoes: ['chamados'], equipe_id: null, equipes: [], supervisiona_ids: [1] } },
  // Quem acompanha (Ver todas as demandas), com e sem a função de apontamentos internos
  // Acompanha com "Editar dados das demandas" e "Transferir demandas" (sem protocolo: pode editar o título)
  'demanda-acompanha-edita': { view: 'demanda', faltaEnvio: null, titulo: 'Demanda', demanda: { ...demanda, voalle_protocolo: null }, eventos: eventos.filter((e) => !e.interno), equipe: [], tipos: [], categorias: [], atende: false, acompanha: true, edita: true, internos: false, transfere: true, equipesTransf: [{ id: 1, nome: 'Sistemas (T.I)' }, { id: 2, nome: 'Marketing' }], atendentes: { 2: [{ id: 3, nome: 'Vann' }] }, pessoas: [{ id: 2, nome: 'Bruna', equipe_id: 1 }], equipesSol: [{ id: 1, nome: 'Comercial' }], usuario: { ...usuario, id: 9, funcoes: ['demandas.ver_todas', 'demandas.acomp_editar', 'demandas.acomp_transferir'], equipe_id: null, equipes_ids: [], supervisiona_ids: [] } },
  'demanda-acompanha-edita-sem-sol': { view: 'demanda', faltaEnvio: null, titulo: 'Demanda', demanda: { ...demanda, sem_solicitante: true, solicitante_nome: 'Sem solicitante' }, eventos: [], equipe: [], tipos: [], categorias: [], atende: false, acompanha: true, edita: true, internos: false, pessoas: [{ id: 2, nome: 'Bruna', equipe_id: 1 }], equipesSol: [{ id: 1, nome: 'Comercial' }], usuario: { ...usuario, id: 9, funcoes: ['demandas.ver_todas', 'demandas.acomp_editar'], equipe_id: null, equipes_ids: [], supervisiona_ids: [] } },
  'demanda-acompanha': { view: 'demanda', faltaEnvio: null, titulo: 'Demanda', demanda, eventos, equipe: [], tipos: [], categorias: [], atende: false, acompanha: true, internos: true, pessoas: [], equipesSol: [], usuario: { ...usuario, id: 9, funcoes: ['demandas.ver_todas', 'demandas.apontamentos'], equipe_id: null } },
  'demanda-acompanha-sem-internos': { view: 'demanda', faltaEnvio: null, titulo: 'Demanda', demanda, eventos: eventos.filter((e) => !e.interno), equipe: [], tipos: [], categorias: [], atende: false, acompanha: true, internos: false, pessoas: [], equipesSol: [], usuario: { ...usuario, id: 9, funcoes: ['demandas.ver_todas'], equipe_id: null } },
  painel: { titulo: 'Painel', aba: 'demandas', demandas: [demanda, { ...demanda, id: 8, encerrada: true, voalle_protocolo: null }], equipe, equipes: [{ id: 1, nome: 'Sistemas (T.I)', atende: true, supervisiona: false }], tipos, filtros: { equipe: null, responsavel: 'todos', status: 'abertas', q: '' }, periodo: { ativos: [], abertura_de: '', abertura_ate: '', conclusao_de: '', conclusao_ate: '', prazo_de: '', prazo_ate: '' }, rotulosPeriodo: { abertura: 'Abertura', conclusao: 'Conclusão', prazo: 'Prazo' }, limparPeriodo: '/painel' },
  'painel-periodo': { view: 'painel', titulo: 'Painel', aba: 'demandas', demandas: [demanda], equipe, equipes: [{ id: 2, nome: 'Marketing', atende: false, supervisiona: true }, { id: 1, nome: 'Sistemas (T.I)', atende: true, supervisiona: false }], tipos, filtros: { equipe: 2, responsavel: 'todos', status: 'todas', q: '' }, periodo: { ativos: ['abertura', 'conclusao'], abertura_de: '2026-11-01', abertura_ate: '2026-11-30', conclusao_de: '2026-12-01', conclusao_ate: '', prazo_de: '', prazo_ate: '' }, rotulosPeriodo: { abertura: 'Abertura', conclusao: 'Conclusão', prazo: 'Prazo' }, limparPeriodo: '/painel?status=todas' },
  demanda: { titulo: 'Demanda', faltaEnvio: null, demanda, eventos, equipe, tipos, categorias, atende: true, pessoas: [{ id: 2, nome: 'Bruna', equipe_id: 5 }], equipesSol: [{ id: 5, nome: 'Comercial' }] },
  'demanda-so-sistema': { view: 'demanda', faltaEnvio: null, titulo: 'Demanda', demanda: { ...demanda, voalle_protocolo: null, sem_voalle: true, solicitante_externo: 'Fulano', aberta_por: 1, aberta_por_nome: 'Admin' }, eventos, equipe, tipos, categorias, atende: true, pessoas: [{ id: 2, nome: 'Bruna', equipe_id: 5 }], equipesSol: [{ id: 5, nome: 'Comercial' }] },
  'demanda-triagem-voalle': { view: 'demanda', faltaEnvio: null, titulo: 'Demanda', demanda: { ...demanda, triagem_voalle_erro: 'Erro de teste da Voalle' }, eventos, equipe, tipos, categorias, atende: true, pessoas: [{ id: 2, nome: 'Bruna', equipe_id: 5 }], equipesSol: [{ id: 5, nome: 'Comercial' }] },
  'demanda-sem-solicitante': { view: 'demanda', faltaEnvio: 'Defina o solicitante antes de enviar.', titulo: 'Demanda', demanda: { ...demanda, voalle_protocolo: null, sem_voalle: true, sem_solicitante: true, solicitante_nome: 'Sem solicitante', solicitante_equipe: null, solicitante_equipe_id: null, aberta_por: 1, aberta_por_nome: 'Admin' }, eventos, equipe, tipos, categorias, atende: true, pessoas: [{ id: 2, nome: 'Bruna', equipe_id: 5 }], equipesSol: [{ id: 5, nome: 'Comercial' }] },
  'demanda-nova-sem': { view: 'demanda-nova', titulo: 'Nova', erro: null, atendentes: {}, valores: { modo: 'atendimento', solicitante_id: 'nenhum', enviar_voalle: true }, equipes: [{ id: 1, nome: 'Sistemas (T.I)' }], pessoas: [{ id: 2, nome: 'Bruna', equipe_id: 5 }], equipesSol: [{ id: 5, nome: 'Comercial' }] },
  'admin/usuarios': { titulo: 'U', perfisAcesso: [{ id: 1, nome: 'Solicitante', descricao: 'Abre chamados', funcoes: ['organizacao'], qtd_usuarios: 2, qtd_lixeira: 0, nomes_usuarios: ['Bruna', 'Carla'] }, { id: 2, nome: 'Atendente', descricao: null, funcoes: ['atendimento', 'dashboards'], qtd_usuarios: 0, qtd_lixeira: 1, nomes_usuarios: [] }, { id: 3, nome: 'Administrador', descricao: 'Tudo', funcoes: Object.keys(helpers.FUNCOES), qtd_usuarios: 1, qtd_lixeira: 0, nomes_usuarios: ['Admin'] }, { id: 4, nome: 'Vazio', descricao: null, funcoes: [], qtd_usuarios: 0, qtd_lixeira: 0, nomes_usuarios: [] }], grupos: helpers.GRUPOS_FUNCOES, usuarios: [{ ...usuario, ativo: true, voalle_pessoa_id: 123, equipe_ids: [1, 2], equipe_nome: 'Marketing, Sistemas (T.I)', supervisiona_nomes: 'Gerência' }, { ...usuario, id: 2, cpf: null, perfil_id: 1, perfil_nome: 'Solicitante', equipe_id: null, ativo: false }, { ...usuario, id: 4, perfil_id: null, perfil_nome: null, equipe_id: null, ativo: true }], equipes: [{ id: 1, nome: 'Sistemas (T.I)', ativo: true, recebe_chamados: true }, { id: 2, nome: 'Marketing', ativo: true, recebe_chamados: true }, { id: 5, nome: 'Gerência', ativo: true, recebe_chamados: false }, { id: 6, nome: 'Antiga', ativo: false, recebe_chamados: false }], semCpf: [{ nome: 'Fulano' }], lixeiraUsuarios: [{ id: 7, nome: 'Na Lixeira', email_original: 'x@y.com', perfil: 'Atendente', equipe_nome: 'Marketing', excluido_por_nome: 'Admin', excluido_em: new Date() }], excluidos: [{ id: 1, nome: 'Ciclano (excluído)', perfil: 'atendente', equipe_nome: 'Marketing', modo: 'historico_preservado', excluido_por_nome: 'Admin', excluido_em: new Date() }] },
  'admin/usuarios-lixeira': { titulo: 'L', lixeiraUsuarios: [{ id: 7, nome: 'Na Lixeira', email_original: 'x@y.com', perfil: 'Atendente', equipe_nome: 'Marketing', excluido_por_nome: 'Admin', excluido_em: new Date() }], excluidos: [{ id: 1, nome: 'Ciclano (excluído)', perfil: 'atendente', equipe_nome: 'Marketing', modo: 'historico_preservado', excluido_por_nome: 'Admin', excluido_em: new Date() }] },
  'admin/usuarios-cadastros': { titulo: 'C', cadastrosPendentes: 1, equipes: [{ id: 1, nome: 'Sistemas (T.I)', ativo: true, recebe_chamados: true }, { id: 5, nome: 'Comercial', ativo: true, recebe_chamados: false }],
    perfisAcesso: [{ id: 1, nome: 'Solicitante', funcoes: ['chamados'] }, { id: 2, nome: 'Atendente', funcoes: ['atendimento', 'dashboards'] }, { id: 3, nome: 'Vazio', funcoes: [] }],
    pendentes: [{ id: 4, nome: 'Ana', email: 'a@x.com', cpf: '52998224725', perfil_id: 2, perfil_nome: 'Atendente', equipe_id: 1, equipe_nome: 'Sistemas (T.I)', criado_em: new Date() },
      { id: 5, nome: 'Beto', email: 'b@x.com', cpf: '11144477735', perfil_id: null, perfil_nome: null, equipe_id: null, equipe_nome: null, criado_em: new Date() }],
    decididos: [{ id: 1, nome: 'Carla', email: 'c@x.com', situacao: 'aprovado', decidido_por_nome: 'Admin', decidido_em: new Date(), motivo: null }, { id: 2, nome: 'Davi', email: 'd@x.com', situacao: 'recusado', decidido_por_nome: null, decidido_em: new Date(), motivo: 'Não é da empresa' }] },
  'admin/usuarios-cadastros-vazia': { view: 'admin/usuarios-cadastros', titulo: 'C', equipes: [], perfisAcesso: [], pendentes: [], decididos: [] },
  'admin/usuarios-lixeira-vazia': { view: 'admin/usuarios-lixeira', titulo: 'L', lixeiraUsuarios: [], excluidos: [] },
  'admin/perfis': { titulo: 'P', perfisAcesso: [{ id: 1, nome: 'Solicitante', descricao: 'Abre chamados', funcoes: ['organizacao'], qtd_usuarios: 2, qtd_lixeira: 0, nomes_usuarios: ['Bruna', 'Carla'] }, { id: 2, nome: 'Atendente', descricao: null, funcoes: ['atendimento', 'dashboards'], qtd_usuarios: 0, qtd_lixeira: 1, nomes_usuarios: [] }, { id: 3, nome: 'Administrador', descricao: 'Tudo', funcoes: Object.keys(helpers.FUNCOES), qtd_usuarios: 1, qtd_lixeira: 0, nomes_usuarios: ['Admin'] }, { id: 4, nome: 'Vazio', descricao: null, funcoes: [], qtd_usuarios: 0, qtd_lixeira: 0, nomes_usuarios: [] }], grupos: helpers.GRUPOS_FUNCOES },
  'admin/equipes': { titulo: 'E', voalleErro: null, voalleListas: { tiposPorEquipe: { 'SIS – Sistemas': [{ id: 1071, codigo: 'SIS99', nome: 'Demandas Gerais' }] }, slas: [{ id: 108, nome: '2 dias (8x5)' }], locais: [{ id: 1, nome: 'MI – MAIS INTERNET' }] }, pessoas: [{ id: 1, nome: 'Admin', email: 'a@x.com', perfil_nome: 'Administrador', equipe_nome: 'Sistemas (T.I)' }, { id: 2, nome: '</script><b>Bruna</b>', email: 'b@x.com', perfil_nome: null, equipe_nome: null }],
    membros: { 1: [{ id: 1, nome: 'Admin', email: 'a@x.com', ativo: true, principal: true, perfil_nome: 'Administrador' }, { id: 3, nome: 'Inativo', email: 'i@x.com', ativo: false, principal: false, perfil_nome: null }] },
    equipes: [{ id: 1, nome: 'Sistemas (T.I)', ativo: true, recebe_chamados: true, voalle_abertura_automatica: true, qtd_membros: 3, qtd_atendentes: 2, qtd_abertas: 3, voalle_tipo_id: 1071, voalle_sla_id: 108, voalle_local_id: 1, supervisores_ids: [1, 9], supervisores_nomes: 'Admin, Velho', supervisores_lista: [{ id: 1, nome: 'Admin' }, { id: 9, nome: 'Velho (inativo)' }] },
      { id: 5, nome: 'Comercial', ativo: true, recebe_chamados: false, voalle_abertura_automatica: false, qtd_membros: 4, qtd_atendentes: 0, qtd_abertas: 0, supervisores_ids: [], supervisores_nomes: null },
      { id: 6, nome: 'Antiga', ativo: false, recebe_chamados: true, voalle_abertura_automatica: true, qtd_membros: 0, qtd_atendentes: 0, qtd_abertas: 1, supervisores_ids: [], supervisores_nomes: null }] },
  'admin/equipes-sem-voalle': { view: 'admin/equipes', titulo: 'E', voalleErro: null, voalleListas: null, pessoas: [], membros: {}, equipes: [] },
  'admin/equipes-voalle-erro': { view: 'admin/equipes', titulo: 'E', voalleErro: 'Tempo esgotado', voalleListas: null, pessoas: [], membros: {}, equipes: [{ id: 2, nome: 'Marketing', ativo: true, recebe_chamados: true, voalle_abertura_automatica: true, qtd_membros: 0, qtd_atendentes: 0, qtd_abertas: 0, supervisores_ids: [], supervisores_nomes: null }] },
  notificacoes: { titulo: 'N', notificacoes: notifs, filtro: 'todas' },
  'admin/backup': { titulo: 'Backup', disponivel: true, versao: '1.39.0', dias: 30, copias: [{ nome: 'antes-de-restaurar-2026-12-04-1530.zip', bytes: 2.5e6, criado_em: new Date() }] },
  'admin/manutencao': { titulo: 'Manutenção', cfg: { ativo: true, dias: 30, pasta: '/home/sistema/mais_system' }, ignoradaEm: new Date(), proxima: new Date(Date.now() + 864e5), pendente: false, manutencao: { pendente: true, dias: 30, pasta: '/home/sistema/mais_system', abrir: true } },
  'admin/manutencao-pendente': { view: 'admin/manutencao', titulo: 'Manutenção', cfg: { ativo: true, dias: 30, pasta: '/x' }, ignoradaEm: null, proxima: null, pendente: true },
  'admin/manutencao-desligado': { view: 'admin/manutencao', titulo: 'Manutenção', cfg: { ativo: false, dias: 30, pasta: '/x' }, ignoradaEm: null, proxima: null, pendente: false },
  'admin/backup-indisponivel': { view: 'admin/backup', titulo: 'Backup', disponivel: false, versao: '1.39.0', dias: 30, copias: [] },
  'admin/servidor': { titulo: 'Servidor', m: { medidoEm: new Date(), discoTotal: 40*1073741824, discoLivre: 30*1073741824, discoUsado: 10*1073741824, discoPct: 25, bancoBytes: 9e6, anexosBytes: 2e8, anexosQtd: 120, memTotal: 4*1073741824, memLivre: 3*1073741824, memPct: 25, cpus: 2, carga: 0.1 }, cresc: { dias: 2, suficiente: false }, alertas: [], lim: { discoAtencao: 80, discoCritico: 90, memoria: 90, previsaoDias: 60 }, fmtGB: (b) => (b / 1024 ** 3).toFixed(1) + ' GB' },
  'admin/servidor-alerta': { view: 'admin/servidor', titulo: 'Servidor', m: { ...{ medidoEm: new Date(), discoTotal: 40*1073741824, discoLivre: 30*1073741824, discoUsado: 10*1073741824, discoPct: 25, bancoBytes: 9e6, anexosBytes: 2e8, anexosQtd: 120, memTotal: 4*1073741824, memLivre: 3*1073741824, memPct: 25, cpus: 2, carga: 0.1 }, discoPct: 92, discoLivre: 3*1073741824, memPct: 95 }, cresc: { dias: 30, suficiente: true, discoMes: 2e9, bancoMes: 1e6, anexosMes: 1.9e9, diasAteCritico: 20 }, alertas: [{ criado_em: new Date(), nivel: 'critico', titulo: 'Disco CRÍTICO', texto: 'Restam 3 GB' }, { criado_em: new Date(), nivel: 'atencao', titulo: 'Previsão', texto: null }], lim: { discoAtencao: 80, discoCritico: 90, memoria: 90, previsaoDias: 60 }, fmtGB: (b) => (b / 1024 ** 3).toFixed(1) + ' GB' },
  'admin/categorias-verificar': { view: 'admin/categorias', titulo: 'C', categorias: categorias.map((x) => ({ ...x, equipe_id: 1, equipe_nome: 'Sistemas (T.I)' })), equipes: [{ id: 1, nome: 'Sistemas (T.I)' }], verificacao: { porId: Object.fromEntries(categorias.flatMap((x) => [x, ...(x.subcategorias || [])]).map((x, i) => [x.id, [{ situacao: 'ok', texto: 'Vinculada', detalhe: 'Confirmada.' }, { situacao: 'erro', texto: 'Erro na Voalle', detalhe: 'Matriz não encontrada' }, { situacao: 'pendente', texto: 'Não testada', detalhe: 'x' }, { situacao: 'sem', texto: 'Sem código', detalhe: 'y' }][i % 4]])), resumo: { ok: 1, erro: 1, pendente: 1, sem: 1 }, avisos: ['Aviso de teste'] } },
  'admin/categorias': { titulo: 'C', categorias: categorias.map((x) => ({ ...x, equipe_id: 1, equipe_nome: 'Sistemas (T.I)' })), equipes: [{ id: 1, nome: 'Sistemas (T.I)' }] },
  'admin/andamentos': { titulo: 'A', tipos },
  'painel-kanban': { titulo: 'Meu Kanban', variasEquipes: true, aba: 'kanban', diasFinalizadas: 30, prefKanban: { ordem: { finalizada: 'prioridade' }, busca: 'teste', periodo: {} }, periodo: { ativos: [], abertura_de: '', abertura_ate: '', conclusao_de: '', conclusao_ate: '', prazo_de: '', prazo_ate: '' }, rotulosPeriodo: { abertura: 'Abertura', conclusao: 'Conclusão', prazo: 'Prazo' }, limparPeriodo: '/painel/kanban', colunas: {
    nao_iniciada: [{ ...demanda, prazo: null, peso: null }],
    andamento: [{ ...demanda, id: 9, peso: 5, kanban_grupos: { prazo: { g: helpers.hoje(), p: 2 } }, prazo: helpers.hoje(), responsavel_nome: 'Jeff', descricao: '</script><b>x</b>' }],
    finalizada: [{ ...demanda, id: 10, encerrada: true, concluida_em: new Date(), prazo: '2099-01-01' }, { ...demanda, id: 11, encerrada: true, concluida_em: new Date(), prazo: null }],
  } },
  'painel-dashboards': (() => {
    const serie = [{ ini: '2026-11-01', rotulo: 'nov/26', abertas: 5, no_prazo: 3, atrasadas: 1, sem_prazo: 1, entregues: 5 }, { ini: '2026-12-01', rotulo: 'dez/26', abertas: 2, no_prazo: 0, atrasadas: 0, sem_prazo: 0, entregues: 0 }];
    const graficos = require('../src/services/graficos');
    const { AGRUPAMENTOS, ENTREGAS, lerFiltros } = require('../src/services/dashboards');
    const linhas = [{ nome: 'Comercial', no_prazo: 2, atrasadas: 1, sem_prazo: 0, total: 3 }];
    return {
      titulo: 'Dashboards', aba: 'dashboards', equipes: [{ id: 1, nome: 'Sistemas (T.I)' }], equipesPainel: [{ id: 1, nome: 'Sistemas (T.I)', atende: true, supervisiona: false }], filtros: { ...lerFiltros({ de: '2026-01-01', ate: '2026-12-31', entrega: 'atrasada', responsavel: '3' }, [1], [3]), avisos: ['Aviso'] }, agrupamentos: AGRUPAMENTOS, entregas: ENTREGAS, tipos, atendentes: equipe, serie,
      indicadores: { abertas: 7, entregues: 5, no_prazo: 3, atrasadas: 1, pct_no_prazo: 75, tempo_medio: 2.4, em_aberto: 4, vencidas: 1, vencem_logo: 2 },
      quebras: { solicitante: { titulo: 'Por equipe do solicitante', linhas }, pessoa: { titulo: 'Por pessoa', linhas: [] } },
      svgTendencia: graficos.linhas(serie, [{ chave: 'abertas', nome: 'Abertas', classe: 's1' }, { chave: 'entregues', nome: 'Entregues', classe: 's2' }], 'T'),
      svgPrazo: graficos.colunas(serie, [{ chave: 'no_prazo', nome: 'No prazo', classe: 'ok' }, { chave: 'atrasadas', nome: 'Atrasadas', classe: 'atraso' }, { chave: 'sem_prazo', nome: 'Sem prazo', classe: 'neutro' }], 'P'),
    };
  })(),
  organizacao: { titulo: 'Organização pessoal', pessoas: [{ id: 1, nome: 'Admin' }], limites: require('../src/services/organizacao').LIMITES, estado: {
    arquivados: 2, etiquetas: [{ id: 1, nome: 'Urgente', cor: '#c62828' }],
    listas: [{ id: 1, titulo: 'A fazer', cor: null, cartoes: [{ id: 1, lista_id: 1, titulo: '</script><b>x</b>', descricao: 'd', cor: '#1976d2', concluido: true, inicio: null, prazo: '2026-12-10', etiquetas: [1], membros: [1], comentarios: 2, checklist: [{ id: 1, texto: 'a', feito: true }] }] }],
  } },
  'painel-excluidas': { titulo: 'X', aba: 'excluidas', equipes: [{ id: 1, nome: 'Sistemas (T.I)' }], equipeFiltro: null, lixeira: [{ id: 5, titulo: 'Na lixeira', voalle_protocolo: 'P1', excluida_em: new Date(), motivo_exclusao: 'Teste', solicitante_nome: 'Bruna', excluida_por_nome: 'Admin', qtd_eventos: 3, qtd_imagens: 1 }], excluidas: [{ id: 1, demanda_id: 9, titulo: 'Teste', solicitante_nome: 'Bruna', voalle_protocolo: null, motivo: 'Duplicada', excluida_por_nome: 'Admin', excluida_em: new Date(), resumo: { status: 'Recebida', eventos: 3, imagens: 1 } }] },
};

// Dashboards de todas as equipes (área Acompanhamento): mesma tela, com o filtro de equipe e a quebra "Por equipe"
casos['painel-dashboards-todas'] = (() => {
    const c = casos['painel-dashboards'];
    const { lerFiltros } = require('../src/services/dashboards');
    return { ...c, view: 'painel-dashboards', titulo: 'Dashboards – todas as equipes', todas: true, urlBase: '/demandas/todas/dashboards',
      equipes: [{ id: 1, nome: 'Sistemas (T.I)' }, { id: 2, nome: 'Marketing' }], atendentes: [{ id: 3, nome: 'Vann', equipe_nome: 'Sistemas (T.I)' }],
      filtros: { ...lerFiltros({ equipe: '2', responsavel: '3' }, [1], [3], [1, 2]), avisos: [] },
      quebras: { ...c.quebras, equipe: { titulo: 'Por equipe', linhas: [{ nome: 'Marketing', no_prazo: 1, atrasadas: 0, sem_prazo: 0, total: 1 }] } } };
  })();
// Dashboards de quem atende numa equipe e supervisiona outra: filtro Equipe entre as duas
casos['painel-dashboards-equipes'] = (() => {
    const c = casos['painel-dashboards-todas'];
    const { lerFiltros } = require('../src/services/dashboards');
    return { ...c, titulo: 'Dashboards – suas equipes', todas: false, urlBase: '/painel/dashboards', equipesPainel: [{ id: 2, nome: 'Marketing', atende: false, supervisiona: true }, { id: 1, nome: 'Sistemas (T.I)', atende: true, supervisiona: false }],
      filtros: { ...lerFiltros({}, [1], [3], [1, 2]), avisos: [] } };
  })();
casos['painel-dashboards-supervisionada'] = { ...casos['painel-dashboards-equipes'], filtros: { ...casos['painel-dashboards-equipes'].filtros, equipe: 2 } };
// Quem vê todas as equipes (Ver todas as demandas): filtro com "Suas equipes" e "Outras equipes"
// Listas paginadas: página do meio (botões dos dois lados) e uma página só (sem botões)
casos['painel-paginado'] = { ...casos.painel, view: 'painel', pag: { total: 64, porPagina: 25, pagina: 2, paginas: 3, primeiro: 26, ultimo: 50 }, opcoesPorPagina: [5, 10, 20, 25, 50, 100] };
casos['minhas-paginado'] = { ...casos.minhas, view: 'minhas', pag: { total: 12, porPagina: 5, pagina: 1, paginas: 3, primeiro: 1, ultimo: 5 }, opcoesPorPagina: [5, 10, 20, 25, 50, 100] };
casos['minhas-vazia-paginada'] = { ...casos.minhas, view: 'minhas', demandas: [], pag: { total: 0, porPagina: 25, pagina: 1, paginas: 1, primeiro: 0, ultimo: 0 }, opcoesPorPagina: [5, 10, 20, 25, 50, 100] };
casos['painel-filtros-novos'] = { ...casos['painel-paginado'], filtros: { ...casos.painel.filtros, status: 'entregues_atraso', tipo: '3', categoria: '', solicitante: '2', ordem: 'recentes' }, diasAVencer: 7,
  opcoesFiltros: { tipos: [{ id: 3, nome: 'Power BI <x>' }, { id: 4, nome: 'Voalle' }], categorias: [{ id: 7, nome: 'Ajustes', tipo_id: 3 }, { id: 8, nome: 'Relatórios', tipo_id: 4 }], solicitantes: [{ id: 2, nome: 'Bruna' }] },
  ordensLista: require('../src/services/demandas').ORDENS_LISTA,
  etiquetas: [{ rotulo: 'Status: Entregues em atraso', tirar: { status: 'abertas' } }, { rotulo: 'Tipo: Power BI <x>', tirar: { tipo: '', categoria: '' } }], qtdFiltros: 2, limparFiltros: { status: 'abertas', tipo: '' } };
casos['painel-filtros-sem-tipo'] = { ...casos['painel-filtros-novos'], filtros: { ...casos.painel.filtros, tipo: '', categoria: '8', solicitante: '', ordem: 'prazo' } };
casos['painel-todas'] = { ...casos.painel, view: 'painel', todas: true, filtros: { ...casos.painel.filtros, equipe: 2 },
  equipes: [{ id: 2, nome: 'Marketing', atende: false, supervisiona: false, outra: true }, { id: 1, nome: 'Sistemas (T.I)', atende: true, supervisiona: true, outra: false }],
  usuario: { ...usuario, funcoes: ['demandas.ver_todas', 'dashboards.todas'], equipe_id: null, equipes: [], equipes_ids: [] } };
// Supervisor que não atende: só a lista (sem Kanban e Excluídas no menu), com a dica da supervisão
// Filtros ativos (etiquetas com X e "Limpar filtros"; texto com aspas e < vai escapado no atributo)
casos['painel-filtros'] = { ...casos['painel-periodo'], view: 'painel', qtdFiltros: 3,
  etiquetas: [{ rotulo: 'Equipe: Marketing', tirar: { equipe: '' } }, { rotulo: 'Abertura – De: 01/11/2026', tirar: { abertura_de: '' } }, { rotulo: 'Pesquisa: "<b>x"', tirar: { q: '' } }],
  limparFiltros: { equipe: '', responsavel: 'todos', status: 'abertas', q: '', abertura_de: '', abertura_ate: '' } };
casos['notif-menu'] = { view: 'partials/notif-menu', titulo: 'x', notifQtd: 2, notifRecentes: notifs };
casos['painel-supervisor'] = { ...casos.painel, view: 'painel', equipes: [{ id: 2, nome: 'Marketing', atende: false, supervisiona: true }],
  usuario: { ...usuario, funcoes: ['chamados'], equipe_id: null, equipes: [], equipes_ids: [], supervisiona: [{ id: 2, nome: 'Marketing' }], supervisiona_ids: [2], supervisiona_nomes: ['Marketing'] } };
// Excluídas de quem atende em mais de uma equipe: filtro e coluna Equipe
casos['painel-excluidas-varias'] = { ...casos['painel-excluidas'], view: 'painel-excluidas', equipes: [{ id: 1, nome: 'Sistemas (T.I)' }, { id: 2, nome: 'Marketing' }], equipeFiltro: 2,
  lixeira: casos['painel-excluidas'].lixeira.map((x) => ({ ...x, equipe_nome: 'Marketing' })), excluidas: casos['painel-excluidas'].excluidas.map((x) => ({ ...x, equipe_nome: 'Marketing' })) };

// Lembretes da demanda: equipe (com e sem lembretes) e quem acompanha
const comLembretes = { lembra: true, unidadesLembrete: require('../src/services/lembretes').UNIDADES, lembretes: [{ id: 1, mensagem: 'Checar <b>com a Apple</b>', tempo: 'A cada 30 minutos', ativo: true, proximo_em: new Date() }, { id: 2, mensagem: 'Uma vez', tempo: 'Uma vez, 2 dias depois de criado', ativo: false, proximo_em: new Date() }] };
casos['demanda-lembretes'] = { ...casos.demanda, view: 'demanda', ...comLembretes };
casos['demanda-lembretes-vazio'] = { ...casos['demanda-lembretes'], lembretes: [] };
casos['demanda-lembretes-acompanha'] = { ...casos['demanda-acompanha'], ...comLembretes };

// Organização pessoal com um cartão compartilhado por outra pessoa
casos['organizacao-compartilhado'] = { ...casos.organizacao, view: 'organizacao', abrir: 9, pessoas: [{ id: 1, nome: 'Admin', pode: true }, { id: 2, nome: 'Bruna', pode: true }], estado: { ...casos.organizacao.estado,
  compartilhados: [{ id: 9, titulo: 'Campanha <b>', descricao: 'Texto </script>', cor: null, concluido: false, inicio: null, prazo: '2026-12-28', dono_id: 2, dono_nome: 'Bruna', etiquetas: [], etqs: [{ nome: 'Urgente', cor: '#c62828' }], membros: [1], comentarios: 1, checklist: [{ id: 5, texto: 'Arte', feito: false }] }] } };

// Checklist: equipe (com e sem itens, demanda aberta) e quem só consulta
const itensCheck = [{ id: 1, texto: 'Validar <b>', feito: true, feito_por_nome: 'Jeff' }, { id: 2, texto: 'Publicar </script>', feito: false }];
casos['demanda-checklist'] = { ...casos['demanda-lembretes'], internos: true, checklist: itensCheck, mudaChecklist: true, limiteItem: 500 };
casos['demanda-checklist-vazia'] = { ...casos['demanda-checklist'], checklist: [] };
casos['demanda-checklist-consulta'] = { ...casos['demanda-acompanha'], checklist: itensCheck, mudaChecklist: false, limiteItem: 500 };

// Agenda: próprio, convite, dia inteiro de vários dias, muitos no mesmo dia, e a tela vazia
const compromisso = { id: 1, dono_id: 1, dono_nome: 'Admin', meu: true, titulo: 'Reunião </script><b>x', descricao: 'Pauta', local: 'Sala 2', inicio: '2026-12-28T14:00', fim: '2026-12-28T15:00', ultimo: '2026-12-28T14:59', quando: '28/12/2026, 14:00 às 15:00', dia_inteiro: false, passou: false, convidados: [{ id: 2, nome: 'Bruna' }], avisos: [15, 1440] };
const agendaSrv = require('../src/services/agenda');
casos.agenda = { titulo: 'Agenda', dia: '2026-12-28', dataHoje: '2026-12-28', grade: agendaSrv.grade('2026-12-28'), pessoas: [{ id: 2, nome: 'Bruna', equipe: null }], avisos: agendaSrv.AVISOS, limites: agendaSrv.LIMITES, naoAchou: false, aberto: compromisso, proximos: [compromisso],
  eventos: [{ ...compromisso, id: 2, dia_inteiro: true, inicio: '2026-12-27T00:00', fim: '2026-12-30T00:00', ultimo: '2026-12-29T23:59', titulo: 'Férias' }, compromisso, { ...compromisso, id: 3, meu: false, dono_nome: 'Bruna' }, { ...compromisso, id: 4 }, { ...compromisso, id: 5, passou: true }] };
casos['agenda-vazia'] = { ...casos.agenda, view: 'agenda', eventos: [], proximos: [], aberto: null, naoAchou: true, pessoas: [] };

// Apresentações: tela (modelo padrão, modelo com marcadores e filtro vazio) e geração de verdade com os dois modelos do sistema
const apres = require('../src/services/apresentacoes');
const pptx = require('../src/services/pptx');
const dadosApres = apres.preparar(Array.from({ length: 30 }, (_, i) => ({ ...demanda, id: 100 + i, titulo: 'Título </script> & "x" '.repeat(1 + (i % 4)), encerrada: i % 2 === 0, concluida_em: i % 2 ? null : new Date(), status_nome: i % 2 ? 'Recebida' : 'Concluída', responsavel_nome: i % 3 ? 'Vann' : null })),
  { titulo: 'Demandas', periodo: 'dezembro de 2026', equipe: 'Sistemas', atendente: 'Todos', filtros: 'x', autor: 'Admin' });
Object.assign(dadosApres, { contagem: 'Demandas abertas', pendentes: dadosApres });
const pontosApres = ['2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'].map((ini, i) => ({ ini, rotulo: 'x', abertas: i * 7, no_prazo: i * 3, atrasadas: i, sem_prazo: i % 2, entregues: i * 4 + (i % 2) }));
const linhasApres = [{ nome: 'Comercial <b> & "x"', no_prazo: 12, atrasadas: 3, sem_prazo: 1, total: 16 }, { nome: 'Sem equipe', no_prazo: 0, atrasadas: 1, sem_prazo: 0, total: 1 }];
dadosApres.painel = { indicadores: { abertas: 30, entregues: 17, no_prazo: 12, atrasadas: 4, pct_no_prazo: 75, tempo_medio: 2.4 }, serie: apres.montarSerie(pontosApres, { nome: '2026', unidade: 'mes', dataHoje: '2026-12-28' }),
  quebras: ['solicitante', 'pessoa', 'subcategoria'].map((chave) => ({ chave, titulo: 'Por ' + chave, linhas: linhasApres })) };
// Dois anos de histórico: o sistema começou em jul/2025 e dezembro de 2026 está no dia 10
const comparativo = require('../src/services/apresentacao-comparar');
const mesesApres = Array.from({ length: 24 }, (_, k) => { const n = k < 6 ? 0 : k < 12 ? 10 : 12; return { ini: `${k < 12 ? 2025 : 2026}-${String((k % 12) + 1).padStart(2, '0')}-01`, abertas: k === 23 ? 6 : n, entregues: n / 2, no_prazo: n / 2, atrasadas: 0 }; });
dadosApres.painel.historico = comparativo.montarHistorico(mesesApres, mesesApres.map((m, k) => (k === 23 ? m : { ...m, abertas: m.abertas / 2 })), 10);
const tudoApres = { agrupar: 'situacao', resumo: true, graficos: true, lista: true, fichas: true };
const padraoApres = apres.modeloDoSistema();
const analiseEx = apres.analisar(apres.modeloExemplo());
const importadoApres = { id: 4, nome: 'Empresa <b>"x"', meu: true, administra: true, para_todos: true, criado_em: new Date(), analise: { ...analiseEx, marcados: false, desconhecidas: ['errado'] }, config: apres.lerConfig({ ...analiseEx, marcados: false }) };
casos['apresentacao-nova'] = { titulo: 'Nova apresentação', nome: 'Reunião "x" <b>', pasta: 3, modelo: padraoApres, modelos: [importadoApres, { ...importadoApres, id: 5, meu: false, administra: false, dono_nome: 'Bruna', analise: analiseEx }, padraoApres], plano: apres.planejar(padraoApres.analise, {}, dadosApres, tudoApres), resumo: dadosApres.resumo,
  filtros: { periodo: 'datas', de: '2026-12-01', ate: '', base: 'abertura', equipe: null, responsavel: '', status: 'todas', tipo: '1', categoria: '', solicitante: '', modelo: 0, titulo: '"><b>', ...tudoApres },
  equipes: [{ id: 1, nome: 'Sistemas (T.I)' }, { id: 2, nome: 'Marketing' }], todas: true, atendentes: equipe, tipos, opcoes: { tipos: [{ id: 1, nome: 'Voalle' }], categorias: [], solicitantes: [{ id: 2, nome: 'Bruna' }] },
  periodos: { meses: [{ valor: 'mes:2026-12', nome: 'dezembro de 2026' }], anos: [{ valor: 'ano:2026', nome: '2026' }] }, statusLista: { todas: 'Todas' }, basesPeriodo: { abertura: 'Abertas no período' }, agrupamentos: apres.AGRUPAR, rodapes: apres.RODAPES, maxMb: apres.MAX_MB,
  marcas: { gerais: apres.MARCAS_GERAIS, blocos: apres.MARCAS_BLOCO, demanda: apres.MARCAS_DEMANDA }, consulta: 'f=1&titulo="><b>' };
const salvasEx = [{ id: 1, titulo: 'Reunião "x" <b>', publico: true, link: 'http://localhost/apresentacao/abc', periodo: 'dezembro de 2026', capa: '<div></div>', pasta_id: null }, { id: 2, titulo: 'Outra', publico: false, link: 'x', periodo: '2026', capa: '', pasta_id: 1 }];
casos.apresentacoes = { titulo: 'Apresentações', pasta: null, pastas: [{ id: 1, nome: 'Diretoria <b>', n: 1 }], total: 2, salvas: salvasEx };
casos['apresentacoes-pasta'] = { ...casos.apresentacoes, view: 'apresentacoes', pasta: { id: 1, nome: 'Diretoria <b>', n: 1 }, salvas: [salvasEx[1]] };
casos['apresentacoes-vazia'] = { ...casos.apresentacoes, view: 'apresentacoes', pastas: [], total: 0, salvas: [] };
casos['apresentacao-nova-marcadores'] = { ...casos['apresentacao-nova'], view: 'apresentacao-nova', modelo: { ...importadoApres, analise: analiseEx }, plano: apres.planejar(analiseEx, {}, dadosApres, tudoApres) };
casos['apresentacao-nova-importado'] = { ...casos['apresentacao-nova'], view: 'apresentacao-nova', modelo: importadoApres, plano: apres.planejar(importadoApres.analise, importadoApres.config, dadosApres, tudoApres) };
casos['apresentacao-nova-vazio'] = { ...casos['apresentacao-nova'], view: 'apresentacao-nova', modelos: [padraoApres], plano: { slides: [], avisos: [] }, equipes: [] };
// Editor, visualizador e link público: o padrão mais um slide de cada modelo da galeria, com fotos deitadas e em pé
const salvasApres = require('../src/services/apresentacoes-salvas');
const itensApres = require('../src/services/apresentacao-itens');
const mais = require('../src/services/apresentacao-mais');
const pngEx = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const fotosEx = new Map([1, 2].map((id) => [id, { id, mime: 'image/png', largura: id * 800, altura: 1200, buffer: pngEx, url: `/apresentacoes/1/foto/${id}` }]));
const daGaleria = itensApres.modelos(dadosApres).flatMap((g) => g.modelos).map(({ item }, i) => (item.blocos ? { ...item, blocos: item.blocos.map((b, k) => (b.tipo === 'foto' ? { ...b, foto: 1 + ((i + k) % 2), modo: k % 2 ? 'inteira' : 'preencher', legenda: k ? 'Legenda <b>' : '' } : b)) } : item));
const dCongelado = { ...JSON.parse(JSON.stringify(salvasApres.congelar({ ...dadosApres, pendentes: dadosApres }))), titulo: 'Entregas </script> "x"' }; // como volta do banco
const salvaEx = { id: 1, titulo: dCongelado.titulo, versao: 1, publico: true, token: 'abc', dados_em: new Date(), filtros: { periodo: 'ano:2020', de: '', ate: '', base: 'abertura' }, d: dCongelado, fotos: fotosEx,
  itens: itensApres.normalizarLista([...mais.roteiro(dadosApres, tudoApres).itens, ...daGaleria, { tipo: 'blocos', layout: 'um', blocos: [{ tipo: 'foto' }] }]) };
casos['apresentacao-editor'] = { titulo: salvaEx.titulo, telaCheia: true, a: salvaEx, periodos: casos['apresentacao-nova'].periodos, filtros: salvaEx.filtros, basesPeriodo: { abertura: 'Abertas no período' },
  dados: { id: 1, titulo: salvaEx.titulo, versao: 1, slides: salvaEx.itens, desenhos: salvasApres.paraEditor(salvaEx), publico: true, link: 'http://localhost/apresentacao/abc', ...salvasApres.opcoesEditor(salvaEx) } };
casos['apresentacao-ver'] = { titulo: salvaEx.titulo, slides: salvasApres.paraApresentar(salvaEx), voltar: null };
casos['apresentacao-ver-indisponivel'] = { view: 'apresentacao-ver', titulo: 'x', slides: [], voltar: null, indisponivel: true };

(async () => {
  let falhas = 0;
  // Nada desenhado pode passar do pé da área livre do padrão (logo e selos) nem das margens laterais
  const conferirArea = (buf) => {
    const x = new pptx.Pptx(buf);
    x.slides.forEach((s, i) => pptx.formas(x.xml(s)).filter((f) => f.rect && !f.noGrupo && f.nome !== 'pic').forEach((f) => {
      if (f.rect.y + f.rect.h > 872 * 6350 || f.rect.x < 120 * 6350 || f.rect.x + f.rect.w > 1800 * 6350) throw new Error(`slide ${i + 1}: uma forma cobre o logo, os selos ou a margem`);
    }));
  };
  const comum = { ...analiseEx, marcados: false };
  for (const [nome, buf, a] of [['padrão', apres.modeloPadrao(), padraoApres.analise], ['com marcadores', apres.modeloExemplo(), analiseEx], ['importado sem marcadores', apres.modeloExemplo(), comum]]) {
    try {
      const plano = apres.planejar(a, {}, dadosApres, tudoApres);
      const gerado = apres.gerar(buf, a, dadosApres, plano);
      if (a.mais) conferirArea(gerado);
      const saida = apres.analisar(gerado); // o arquivo gerado abre de novo, com os slides do plano
      if (saida.slides.length !== plano.slides.length) throw new Error(`${saida.slides.length} slides, plano com ${plano.slides.length}`);
      if (saida.slides.some((s) => s.marcas.length)) throw new Error('sobrou marcador sem trocar');
      console.log(`ok   .pptx ${nome}`);
    } catch (err) {
      falhas += 1;
      console.error(`FALHA .pptx ${nome}: ${err.message}`);
    }
  }
  try {
    const plano = { slides: mais.visiveis(mais.expandir(salvaEx.d, salvaEx.itens, (id) => fotosEx.get(id) || null)) };
    const gerado = mais.gerar(apres.modeloPadrao(), salvaEx.d, plano, fotosEx);
    conferirArea(gerado);
    const n = apres.analisar(gerado).slides.length;
    const web = casos['apresentacao-ver'].slides;
    if (n !== plano.slides.length || web.length !== n) throw new Error(`${n} slides no arquivo, ${plano.slides.length} no plano e ${web.length} na tela`);
    if (web.some((s) => /data-bloco|data-ed|data-fantasma|s-vazio|<b>|<\/script/.test(s.html))) throw new Error('o link público mostra espaço vazio do editor ou texto sem escapar');
    if (mais.roteiro(dadosApres, tudoApres).itens.some((i) => i.tipo === 'proximos')) throw new Error('Próximos passos voltou para o padrão');
    console.log('ok   apresentação editada (.pptx e tela)');
  } catch (err) {
    falhas += 1;
    console.error(`FALHA apresentação editada: ${err.message}`);
  }
  // Comparativos: mês em andamento contra os mesmos dias, ano que começou no meio e o que não dá para comparar
  try {
    const C = comparativo;
    const ver = (item) => { const c = C.montar(dadosApres, item); return c && [c.titulo, ...c.destaques.map((x) => x[0])].join(' | '); };
    const espera = [
      [{ modo: 'meses' }, 'Demandas abertas ficaram estáveis em dezembro | 138 | 0% | +20%'], // até o dia 10: 6 em nov. e 6 em dez.; no ano, de jul. a 10/12: 66 contra 55
      [{ modo: 'anos' }, 'Demandas abertas cresceram 20% de 2025 para 2026 | +20% | 66 | 55'],
      [{ modo: 'periodos', de: '2025-08', para: '2026-08' }, 'Demandas abertas cresceram 20% de agosto de 2025 para agosto de 2026 | +20% | 12 | 10'],
      [{ modo: 'periodos', medida: 'atrasadas' }, 'Entregas com atraso: novembro e dezembro | – | 0 | 0'],
    ];
    for (const [item, certo] of espera) if (ver(item) !== certo) throw new Error(`${JSON.stringify(item)}: "${ver(item)}" em vez de "${certo}"`);
    if (C.montar({ painel: { historico: null, serie: null } }, { modo: 'meses' }) || C.montar({ painel: { serie: dadosApres.painel.serie } }, { modo: 'anos' })) throw new Error('comparou sem ter o outro lado');
    if (!C.montar({ painel: { serie: dadosApres.painel.serie } }, { modo: 'meses' })) throw new Error('apresentação salva antes do comparativo ficou sem o mês a mês');
    const semana = { unidade: 'semana', nome: '2026', parcial: true, pontos: [4, 6, 1].map((abertas, k) => ({ abertas, rotulo: `${k + 1}/12`, completo: `semana de ${k + 1}/12` })) };
    const so = C.montar({ painel: { serie: semana, historico: { dia: 20, meses: [mesesApres[23]].map((m) => ({ ...m, mes: '2026-12', ate_dia: m })) } } }, { modo: 'meses' });
    if (!so || so.grafico.itens.map((i) => i.sub).join('|') !== '|+50%|' || so.destaques[1][0] !== '+50%') throw new Error('com um mês só, devia comparar semana a semana');
    console.log('ok   comparativos');
  } catch (err) {
    falhas += 1;
    console.error(`FALHA comparativos: ${err.message}`);
  }
  // Texto dos dados mudado clicando nele: sai na tela e no .pptx; se o dado mudar, a troca não vale mais
  try {
    const itens = structuredClone(salvaEx.itens);
    const desenhos = salvasApres.paraEditor(salvaEx);
    let feitas = 0;
    itens.forEach((it) => {
      const marca = [...String(desenhos[it.id]?.paginas?.[0] || '').matchAll(/ data-ed="([^"]*)"/g)].map((m) => JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'))).find((e) => e.k === 'dado');
      if (!marca || it.oculto) return;
      it.trocas = [{ pg: 0, onde: marca.onde, n: marca.n, de: marca.de, para: 'Zq7' }, { pg: 0, onde: marca.onde, n: marca.n, de: `${marca.de} antigo`, para: 'Velho9' }];
      feitas += 1;
    });
    const trocada = { ...salvaEx, itens };
    const web = salvasApres.paraApresentar(trocada).map((x) => x.html).join('');
    const x = new pptx.Pptx(mais.gerar(apres.modeloPadrao(), salvaEx.d, { slides: mais.visiveis(mais.expandir(salvaEx.d, itens, (id) => fotosEx.get(id) || null)) }, fotosEx));
    const noArquivo = x.slides.map((p) => x.xml(p).documentElement.textContent).join('');
    if (!feitas || web.split('Zq7').length - 1 < feitas || !noArquivo.includes('Zq7')) throw new Error(`${feitas} trocas feitas, ${web.split('Zq7').length - 1} na tela`);
    if (/Velho9/.test(web + noArquivo) || /data-ed/.test(web)) throw new Error('uma troca antiga continuou valendo ou as marcas do editor saíram na apresentação');
    console.log(`ok   textos trocados no slide (${feitas})`);
  } catch (err) {
    falhas += 1;
    console.error(`FALHA textos trocados no slide: ${err.message}`);
  }
  for (const [view, dados] of Object.entries(casos)) {
    try {
      await ejs.renderFile(path.join(VIEWS, `${dados.view || view}.ejs`), { ...base, ...dados });
      // solicitante também precisa renderizar as telas comuns
      if (['demanda', 'minhas', 'conta', 'demanda-nova'].includes(view)) {
        await ejs.renderFile(path.join(VIEWS, `${view}.ejs`), { ...base, ...dados, atende: false, usuario: { ...usuario, perfil: 'solicitante', perfil_id: 1, perfil_nome: 'Solicitante', funcoes: ['chamados', 'organizacao'], equipe_id: null, equipe_nome: null } });
      }
      console.log(`ok   ${view}`);
    } catch (err) {
      falhas += 1;
      console.error(`FALHA ${view}: ${err.message}`);
    }
  }
  if (falhas) process.exit(1);
  console.log('Tudo certo.');
  process.exit(0);
})();
