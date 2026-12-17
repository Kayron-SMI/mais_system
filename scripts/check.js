// Verificação rápida sem banco: carrega todos os módulos e renderiza todas as telas com dados de exemplo.
// Uso: npm run check
const path = require('path');
const ejs = require('ejs');
const helpers = require('../src/helpers');

require('../src/app'); // garante que todas as rotas e serviços carregam sem erro

const VIEWS = path.join(__dirname, '..', 'views');
const usuario = { id: 1, funcoes: Object.keys(helpers.FUNCOES), perfil_id: 3, perfil_nome: 'Administrador', nome: 'Admin', email: 'a@x.com', cpf: '52998224725', perfil: 'admin', setor_nome: 'Sistemas', equipe_id: 1, equipe_nome: 'Sistemas (T.I)' };
const demanda = {
  equipe_id: 1, equipe_nome: 'Sistemas (T.I)', solicitante_cpf: '52998224725', responsavel_cpf: null,
  id: 7, titulo: 'Ajuste no relatório', descricao: 'Texto\ncom quebra', solicitante_id: 2, solicitante_nome: 'Bruna',
  solicitante_setor: 'Comercial', responsavel_id: null, responsavel_nome: null, status_id: 1, status_nome: 'Recebida',
  categoria_id: 1, categoria_nome: 'Voalle', subcategoria_id: 2, subcategoria_nome: 'Problemas na Voalle', item_id: 3, item_nome: 'Sistema indisponível', peso: 3, prazo: '2020-01-01',
  encerrada: false, criada_em: new Date(), concluida_em: null, precisa_voalle: true,
  voalle_protocolo: '12345', voalle_enviado_em: new Date(), voalle_status_integracao: 'enviado',
};
const tipos = [{ id: 1, nome: 'Recebida', ordem: 1, encerra: false, ativo: true }, { id: 6, nome: 'Concluída', ordem: 6, encerra: true, ativo: true }];
const categorias = [{ id: 1, nome: 'Voalle', ativo: true, subcategorias: [{ id: 2, nome: 'Problemas na Voalle', categoria_pai_id: 1, ativo: true, itens: [{ id: 3, nome: 'Sistema indisponível', categoria_pai_id: 2, ativo: true, voalle_matriz_codigo: 'M1' }] }] }];
const equipe = [{ id: 1, nome: 'Jeff' }, { id: 3, nome: 'Vann' }];
const eventos = [
  { tipo: 'abertura', texto: 'Demanda aberta.', autor_nome: 'Bruna', criado_em: new Date(), interno: false, anexos: [{ id: 3, nome_original: 'c.png', legenda: 'Tela inicial' }] },
  { tipo: 'apontamento', texto: 'Interno', autor_nome: 'Jeff', criado_em: new Date(), interno: true, anexos: [{ id: 1, nome_original: 'a.png', legenda: 'Print do erro' }, { id: 2, nome_original: 'b.png', legenda: null }] },
];

const notifs = [{ id: 1, demanda_id: 7, tipo: 'comentario', titulo: 'Novo comentário de Jeff em #7', texto: 'Olá', lida: false, criada_em: new Date() }, { id: 2, demanda_id: 7, tipo: 'abertura', titulo: 'Nova demanda #7', texto: null, lida: true, criada_em: new Date() }];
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
  { id: 'c0000000013', tipo: 'nota', titulo: 'Prazo de entrega', descricao: '', obrigatorio: true },
  { id: 'c0000000014', tipo: 'nota', titulo: 'Comunicação', descricao: '', obrigatorio: false, rotulos: ['Péssima', 'Ruim', 'Ok', 'Boa', 'Ótima'] },
];
const formulario = { id: 5, titulo: 'Pesquisa', descricao: 'Desc', token: 'abcdefghijklmnop', campos: camposForm, exige_login: true, uma_resposta: true, aceitando: true, mensagem_final: 'Valeu', banner_id: 2, dono_id: 1, dono_nome: 'Admin', sou_dono: true, atualizado_em: new Date() };
const Fsvc = require('../src/services/formularios');
const respForm = [{ id: 1, criada_em: new Date(), usuario_nome: 'Bruna', usuario_email: 'b@x.com', respostas: { c0000000002: 'Ana', c0000000003: 'TI', c0000000004: ['A', 'B'], c0000000006: 4, c0000000007: 30, c0000000009: '2026-12-01', c0000000013: 4 } }, { id: 2, criada_em: new Date(), respostas: { c0000000013: 5, c0000000014: 2 } }];
const baseForm = { titulo: 'Pesquisa', f: formulario, link: 'http://x/f/abc', qtdRespostas: 1 };
const casos = {
  'formularios/lista': { titulo: 'Formulários', formularios: [{ ...formulario, qtd_respostas: 3, ultima_resposta: new Date() }, { ...formulario, id: 6, sou_dono: false, aceitando: false, exige_login: false, qtd_respostas: 0, ultima_resposta: null }], links: { 5: 'http://x/f/a', 6: 'http://x/f/b' } },
  'formularios/lista-vazia': { view: 'formularios/lista', titulo: 'Formulários', formularios: [], links: {} },
  'formularios/editor': { ...baseForm, aba: 'perguntas', tipos: Fsvc.TIPOS, limites: Fsvc.LIMITES },
  'formularios/respostas': { ...baseForm, aba: 'respostas', respostas: respForm, perguntas: camposForm.filter((c) => Fsvc.TIPOS[c.tipo].resposta), pagina: 1, paginas: 2, porPagina: 50, textoResposta: Fsvc.textoResposta },
  'formularios/respostas-vazia': { view: 'formularios/respostas', ...baseForm, qtdRespostas: 0, aba: 'respostas', respostas: [], perguntas: [], pagina: 1, paginas: 1, porPagina: 50, textoResposta: Fsvc.textoResposta },
  'formularios/resumo': { ...baseForm, aba: 'resumo', indicadores: { total: 1, semana: 1, primeira: new Date(), ultima: new Date() }, serie: [{ rotulo: '01/12', respostas: 1 }], svgDias: '<svg></svg>', resumo: Fsvc.resumir(camposForm, respForm), notas: Fsvc.resumirNotas(Fsvc.resumir(camposForm, respForm)) },
  'formularios/resumo-faixas-diferentes': (() => { const cs = [...camposForm, { id: 'c0000000015', tipo: 'nota', titulo: 'Recomendaria (1 a 10)', descricao: '', obrigatorio: false, rotulos: ['Nunca', '', '', '', '', '', '', '', '', 'Com certeza'] }]; const rs = [...respForm, { id: 3, criada_em: new Date(), respostas: { c0000000015: 9 } }]; const resumo = Fsvc.resumir(cs, rs); return { view: 'formularios/resumo', ...baseForm, aba: 'resumo', indicadores: { total: 3, semana: 3, primeira: new Date(), ultima: new Date() }, serie: [], svgDias: '<svg></svg>', resumo, notas: Fsvc.resumirNotas(resumo) }; })(),
  'formulario-publico-nota-10': { view: 'formulario-publico', titulo: 'P', usuario: null, respondente: null, f: { ...formulario, exige_login: false, banner_id: null, campos: [{ id: 'c0000000015', tipo: 'nota', titulo: 'Recomendaria', descricao: '', obrigatorio: true, rotulos: ['Nunca', '', '', '', '', '', '', '', '', 'Com certeza'] }] }, valores: { c_c0000000015: '9' }, erros: {}, situacao: 'aberto', tipos: Fsvc.TIPOS },
  'formularios/resumo-sem-notas': { view: 'formularios/resumo', ...baseForm, aba: 'resumo', indicadores: { total: 0, semana: 0, primeira: null, ultima: null }, serie: [], svgDias: '<svg></svg>', resumo: Fsvc.resumir(camposForm.filter((c) => c.tipo !== 'nota'), []), notas: null },
  'formularios/resumo-notas-vazias': { view: 'formularios/resumo', ...baseForm, aba: 'resumo', indicadores: { total: 0, semana: 0, primeira: null, ultima: null }, serie: [], svgDias: '<svg></svg>', resumo: Fsvc.resumir(camposForm, []), notas: Fsvc.resumirNotas(Fsvc.resumir(camposForm, [])) },
  'formularios/configuracoes': { ...baseForm, aba: 'configuracoes', compartilhados: [{ id: 2, nome: 'Bruna', email: 'b@x.com' }], candidatos: [{ id: 3, nome: 'Jeff' }], funcao: { rotulo: 'Formulários' } },
  'formularios/configuracoes-compartilhado': { view: 'formularios/configuracoes', ...baseForm, f: { ...formulario, sou_dono: false }, aba: 'configuracoes', compartilhados: [], candidatos: [], funcao: { rotulo: 'Formulários' } },
  'formulario-publico': { titulo: 'Pesquisa', usuario: null, respondente: usuario, mainClasse: 'pagina-formulario', f: formulario, valores: { c_c0000000002: 'Ana', c_c0000000004: ['A'] }, erros: { c0000000006: 'Esta pergunta é obrigatória.' }, erroGeral: 'Confira', situacao: 'aberto', tipos: Fsvc.TIPOS },
  'formulario-publico-anonimo': { view: 'formulario-publico', titulo: 'P', usuario: null, respondente: null, f: { ...formulario, exige_login: false, banner_id: null }, valores: {}, erros: {}, situacao: 'aberto', tipos: Fsvc.TIPOS },
  'formulario-publico-enviado': { view: 'formulario-publico', titulo: 'P', usuario: null, f: formulario, valores: {}, erros: {}, situacao: 'enviado', podeOutra: true, tipos: Fsvc.TIPOS },
  'formulario-publico-encerrado': { view: 'formulario-publico', titulo: 'P', usuario: null, f: formulario, valores: {}, erros: {}, situacao: 'encerrado', tipos: Fsvc.TIPOS },
  'formulario-publico-respondido': { view: 'formulario-publico', titulo: 'P', usuario: null, f: formulario, valores: {}, erros: {}, situacao: 'respondido', tipos: Fsvc.TIPOS },
  'formulario-publico-inexistente': { view: 'formulario-publico', titulo: 'P', usuario: null, f: null, valores: {}, erros: {}, situacao: 'inexistente', tipos: Fsvc.TIPOS },
  login: { usuario: null, flash: null, titulo: 'Entrar', erro: 'Erro', email: '', voltar: '/' },
  erro: { titulo: 'Erro', mensagem: 'Msg' },
  conta: { titulo: 'Conta' },
  'demanda-nova': { titulo: 'Nova', erro: null, valores: { modo: 'atendimento', solicitante_id: 'externo', solicitante_nome: 'Fulano', setor_id: 1, enviar_voalle: false }, equipes: [{ id: 1, nome: 'Sistemas (T.I)' }, { id: 2, nome: 'Marketing' }], pessoas: [{ id: 2, nome: 'Bruna', setor_id: 1 }], setores: [{ id: 1, nome: 'Comercial' }, { id: 3, nome: 'Financeiro', voalle_abertura_automatica: false }] },
  minhas: { titulo: 'Minhas', demandas: [demanda], filtros: { status: 'todas', q: '' } },
  'demandas-todas': { titulo: 'Todas as demandas', demandas: [demanda, { ...demanda, id: 12, equipe_id: 2, equipe_nome: 'Marketing' }], equipes: [{ id: 1, nome: 'Sistemas (T.I)' }, { id: 2, nome: 'Marketing' }], filtros: { status: 'abertas', q: '', equipe: 2 }, usuario: { ...usuario, funcoes: ['demandas.ver_todas'], equipe_id: null } },
  'demandas-todas-vazia': { view: 'demandas-todas', titulo: 'Todas as demandas', demandas: [], equipes: [], filtros: { status: 'todas', q: '', equipe: null } },
  // Quem acompanha (Ver todas as demandas), com e sem a função de apontamentos internos
  'demanda-acompanha': { view: 'demanda', faltaEnvio: null, titulo: 'Demanda', demanda, eventos, equipe: [], tipos: [], categorias: [], atende: false, acompanha: true, internos: true, pessoas: [], setores: [], usuario: { ...usuario, id: 9, funcoes: ['demandas.ver_todas', 'demandas.apontamentos'], equipe_id: null } },
  'demanda-acompanha-sem-internos': { view: 'demanda', faltaEnvio: null, titulo: 'Demanda', demanda, eventos: eventos.filter((e) => !e.interno), equipe: [], tipos: [], categorias: [], atende: false, acompanha: true, internos: false, pessoas: [], setores: [], usuario: { ...usuario, id: 9, funcoes: ['demandas.ver_todas'], equipe_id: null } },
  painel: { titulo: 'Painel', qtdLixeira: 2, aba: 'demandas', demandas: [demanda, { ...demanda, id: 8, encerrada: true, voalle_protocolo: null }], equipe, tipos, filtros: { responsavel: 'todos', status: 'abertas', q: '' }, periodo: { ativos: [], abertura_de: '', abertura_ate: '', conclusao_de: '', conclusao_ate: '', prazo_de: '', prazo_ate: '' }, rotulosPeriodo: { abertura: 'Abertura', conclusao: 'Conclusão', prazo: 'Prazo' }, limparPeriodo: '/painel' },
  'painel-periodo': { view: 'painel', titulo: 'Painel', qtdLixeira: 0, aba: 'demandas', demandas: [demanda], equipe, tipos, filtros: { responsavel: 'todos', status: 'todas', q: '' }, periodo: { ativos: ['abertura', 'conclusao'], abertura_de: '2026-11-01', abertura_ate: '2026-11-30', conclusao_de: '2026-12-01', conclusao_ate: '', prazo_de: '', prazo_ate: '' }, rotulosPeriodo: { abertura: 'Abertura', conclusao: 'Conclusão', prazo: 'Prazo' }, limparPeriodo: '/painel?status=todas' },
  demanda: { titulo: 'Demanda', faltaEnvio: null, demanda, eventos, equipe, tipos, categorias, atende: true, pessoas: [{ id: 2, nome: 'Bruna', setor_id: 1 }], setores: [{ id: 1, nome: 'Comercial' }] },
  'demanda-so-sistema': { view: 'demanda', faltaEnvio: null, titulo: 'Demanda', demanda: { ...demanda, voalle_protocolo: null, sem_voalle: true, solicitante_externo: 'Fulano', aberta_por: 1, aberta_por_nome: 'Admin' }, eventos, equipe, tipos, categorias, atende: true, pessoas: [{ id: 2, nome: 'Bruna', setor_id: 1 }], setores: [{ id: 1, nome: 'Comercial' }] },
  'demanda-triagem-voalle': { view: 'demanda', faltaEnvio: null, titulo: 'Demanda', demanda: { ...demanda, triagem_voalle_erro: 'Erro de teste da Voalle' }, eventos, equipe, tipos, categorias, atende: true, pessoas: [{ id: 2, nome: 'Bruna', setor_id: 1 }], setores: [{ id: 1, nome: 'Comercial' }] },
  'demanda-sem-solicitante': { view: 'demanda', faltaEnvio: 'Defina o solicitante antes de enviar.', titulo: 'Demanda', demanda: { ...demanda, voalle_protocolo: null, sem_voalle: true, sem_solicitante: true, solicitante_nome: 'Sem solicitante', solicitante_setor: null, aberta_por: 1, aberta_por_nome: 'Admin' }, eventos, equipe, tipos, categorias, atende: true, pessoas: [{ id: 2, nome: 'Bruna', setor_id: 1 }], setores: [{ id: 1, nome: 'Comercial' }] },
  'demanda-nova-sem': { view: 'demanda-nova', titulo: 'Nova', erro: null, valores: { modo: 'atendimento', solicitante_id: 'nenhum', enviar_voalle: true }, equipes: [{ id: 1, nome: 'Sistemas (T.I)' }], pessoas: [{ id: 2, nome: 'Bruna', setor_id: 1 }], setores: [{ id: 1, nome: 'Comercial' }] },
  'admin/usuarios': { titulo: 'U', perfisAcesso: [{ id: 1, nome: 'Solicitante', descricao: 'Abre chamados', funcoes: ['organizacao'], qtd_usuarios: 2, qtd_lixeira: 0, nomes_usuarios: ['Bruna', 'Carla'] }, { id: 2, nome: 'Atendente', descricao: null, funcoes: ['atendimento', 'dashboards'], qtd_usuarios: 0, qtd_lixeira: 1, nomes_usuarios: [] }, { id: 3, nome: 'Administrador', descricao: 'Tudo', funcoes: Object.keys(helpers.FUNCOES), qtd_usuarios: 1, qtd_lixeira: 0, nomes_usuarios: ['Admin'] }, { id: 4, nome: 'Vazio', descricao: null, funcoes: [], qtd_usuarios: 0, qtd_lixeira: 0, nomes_usuarios: [] }], grupos: helpers.GRUPOS_FUNCOES, usuarios: [{ ...usuario, ativo: true, setor_id: 1, voalle_pessoa_id: 123 }, { ...usuario, id: 2, cpf: null, perfil_id: 1, perfil_nome: 'Solicitante', equipe_id: null, ativo: false }, { ...usuario, id: 4, perfil_id: null, perfil_nome: null, equipe_id: null, ativo: true }], setores: [{ id: 1, nome: 'Sistemas', ativo: true }], equipes: [{ id: 1, nome: 'Sistemas (T.I)', ativo: true }], semCpf: [{ nome: 'Fulano' }], lixeiraUsuarios: [{ id: 7, nome: 'Na Lixeira', email_original: 'x@y.com', perfil: 'Atendente', equipe_nome: 'Marketing', excluido_por_nome: 'Admin', excluido_em: new Date() }], excluidos: [{ id: 1, nome: 'Ciclano (excluído)', perfil: 'atendente', equipe_nome: 'Marketing', modo: 'historico_preservado', excluido_por_nome: 'Admin', excluido_em: new Date() }] },
  'admin/usuarios-lixeira': { titulo: 'L', lixeiraUsuarios: [{ id: 7, nome: 'Na Lixeira', email_original: 'x@y.com', perfil: 'Atendente', equipe_nome: 'Marketing', excluido_por_nome: 'Admin', excluido_em: new Date() }], excluidos: [{ id: 1, nome: 'Ciclano (excluído)', perfil: 'atendente', equipe_nome: 'Marketing', modo: 'historico_preservado', excluido_por_nome: 'Admin', excluido_em: new Date() }] },
  'admin/usuarios-lixeira-vazia': { view: 'admin/usuarios-lixeira', titulo: 'L', lixeiraUsuarios: [], excluidos: [] },
  'admin/perfis': { titulo: 'P', perfisAcesso: [{ id: 1, nome: 'Solicitante', descricao: 'Abre chamados', funcoes: ['organizacao'], qtd_usuarios: 2, qtd_lixeira: 0, nomes_usuarios: ['Bruna', 'Carla'] }, { id: 2, nome: 'Atendente', descricao: null, funcoes: ['atendimento', 'dashboards'], qtd_usuarios: 0, qtd_lixeira: 1, nomes_usuarios: [] }, { id: 3, nome: 'Administrador', descricao: 'Tudo', funcoes: Object.keys(helpers.FUNCOES), qtd_usuarios: 1, qtd_lixeira: 0, nomes_usuarios: ['Admin'] }, { id: 4, nome: 'Vazio', descricao: null, funcoes: [], qtd_usuarios: 0, qtd_lixeira: 0, nomes_usuarios: [] }], grupos: helpers.GRUPOS_FUNCOES },
  'admin/equipes': { titulo: 'E', voalleErro: null, voalleListas: { tiposPorEquipe: { 'SIS – Sistemas': [{ id: 1071, codigo: 'SIS99', nome: 'Demandas Gerais' }] }, slas: [{ id: 108, nome: '2 dias (8x5)' }], locais: [{ id: 1, nome: 'MI – MAIS INTERNET' }] }, equipes: [{ id: 1, nome: 'Sistemas (T.I)', ativo: true, qtd_atendentes: 2, qtd_abertas: 3, voalle_tipo_id: 1071, voalle_sla_id: 108, voalle_local_id: 1 }] },
  notificacoes: { titulo: 'N', notificacoes: notifs, filtro: 'todas' },
  'admin/setores': { titulo: 'S', setores: [{ id: 1, nome: 'Sistemas', ativo: true, qtd_usuarios: 2, voalle_abertura_automatica: true }, { id: 2, nome: 'Financeiro', ativo: true, qtd_usuarios: 1, voalle_abertura_automatica: false }] },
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
  'painel-kanban': { titulo: 'Meu Kanban', qtdLixeira: 0, aba: 'kanban', diasFinalizadas: 30, prefKanban: { ordem: { finalizada: 'prioridade' }, busca: 'teste', periodo: {} }, periodo: { ativos: [], abertura_de: '', abertura_ate: '', conclusao_de: '', conclusao_ate: '', prazo_de: '', prazo_ate: '' }, rotulosPeriodo: { abertura: 'Abertura', conclusao: 'Conclusão', prazo: 'Prazo' }, limparPeriodo: '/painel/kanban', colunas: {
    nao_iniciada: [{ ...demanda, prazo: null, peso: null }],
    andamento: [{ ...demanda, id: 9, peso: 5, prazo: helpers.hoje(), responsavel_nome: 'Jeff', descricao: '</script><b>x</b>' }],
    finalizada: [{ ...demanda, id: 10, encerrada: true, concluida_em: new Date(), prazo: '2099-01-01' }, { ...demanda, id: 11, encerrada: true, concluida_em: new Date(), prazo: null }],
  } },
  'painel-dashboards': (() => {
    const serie = [{ ini: '2026-11-01', rotulo: 'nov/26', abertas: 5, no_prazo: 3, atrasadas: 1, sem_prazo: 1, entregues: 5 }, { ini: '2026-12-01', rotulo: 'dez/26', abertas: 2, no_prazo: 0, atrasadas: 0, sem_prazo: 0, entregues: 0 }];
    const graficos = require('../src/services/graficos');
    const { AGRUPAMENTOS, ENTREGAS, lerFiltros } = require('../src/services/dashboards');
    const linhas = [{ nome: 'Comercial', no_prazo: 2, atrasadas: 1, sem_prazo: 0, total: 3 }];
    return {
      titulo: 'Dashboards', qtdLixeira: 0, aba: 'dashboards', filtros: { ...lerFiltros({ de: '2026-01-01', ate: '2026-12-31', entrega: 'atrasada', responsavel: '3' }, [1], [3]), avisos: ['Aviso'] }, agrupamentos: AGRUPAMENTOS, entregas: ENTREGAS, tipos, atendentes: equipe, serie,
      indicadores: { abertas: 7, entregues: 5, no_prazo: 3, atrasadas: 1, pct_no_prazo: 75, tempo_medio: 2.4, em_aberto: 4, vencidas: 1, vencem_logo: 2 },
      quebras: { setor: { titulo: 'Por setor', linhas }, pessoa: { titulo: 'Por pessoa', linhas: [] } },
      svgTendencia: graficos.linhas(serie, [{ chave: 'abertas', nome: 'Abertas', classe: 's1' }, { chave: 'entregues', nome: 'Entregues', classe: 's2' }], 'T'),
      svgPrazo: graficos.colunas(serie, [{ chave: 'no_prazo', nome: 'No prazo', classe: 'ok' }, { chave: 'atrasadas', nome: 'Atrasadas', classe: 'atraso' }, { chave: 'sem_prazo', nome: 'Sem prazo', classe: 'neutro' }], 'P'),
    };
  })(),
  organizacao: { titulo: 'Organização pessoal', pessoas: [{ id: 1, nome: 'Admin' }], limites: require('../src/services/organizacao').LIMITES, estado: {
    arquivados: 2, etiquetas: [{ id: 1, nome: 'Urgente', cor: '#c62828' }],
    listas: [{ id: 1, titulo: 'A fazer', cor: null, cartoes: [{ id: 1, lista_id: 1, titulo: '</script><b>x</b>', descricao: 'd', cor: '#1976d2', concluido: true, inicio: null, prazo: '2026-12-10', etiquetas: [1], membros: [1], comentarios: 2, checklist: [{ id: 1, texto: 'a', feito: true }] }] }],
  } },
  'painel-excluidas': { titulo: 'X', qtdLixeira: 1, aba: 'excluidas', lixeira: [{ id: 5, titulo: 'Na lixeira', voalle_protocolo: 'P1', excluida_em: new Date(), motivo_exclusao: 'Teste', solicitante_nome: 'Bruna', excluida_por_nome: 'Admin', qtd_eventos: 3, qtd_imagens: 1 }], excluidas: [{ id: 1, demanda_id: 9, titulo: 'Teste', solicitante_nome: 'Bruna', voalle_protocolo: null, motivo: 'Duplicada', excluida_por_nome: 'Admin', excluida_em: new Date(), resumo: { status: 'Recebida', eventos: 3, imagens: 1 } }] },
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

(async () => {
  let falhas = 0;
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
