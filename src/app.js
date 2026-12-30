const path = require('path');
const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);

const { pool } = require('./db');
const helpers = require('./helpers');
const voalle = require('./services/voalle');
const { carregarUsuario, exigirLogin, exigirFuncao } = require('./middleware/auth');
const csrf = require('./middleware/csrf');
const { receberImagens } = require('./services/anexos');
const { contarNaoLidas, listar: listarNotificacoes, ultimaId: ultimaNotificacao } = require('./services/notificacoes');
const manutencao = require('./services/manutencao');
const cadastros = require('./services/cadastros');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
app.set('trust proxy', 1);

app.use(express.static(path.join(__dirname, '..', 'public')));
// Fonte Roboto e ícones Material Symbols servidos pelo próprio sistema (funciona sem internet)
const modulos = path.join(__dirname, '..', 'node_modules');
const cacheLongo = { maxAge: '30d', immutable: true };
app.use('/vendor/roboto', express.static(path.join(modulos, '@fontsource', 'roboto', 'files'), cacheLongo));
app.use('/vendor/material-symbols', express.static(path.join(modulos, 'material-symbols'), cacheLongo));
// Fundo e slides fixos das apresentações (editor e link público)
app.use('/apresentacao-arte', express.static(path.join(__dirname, 'assets', 'apresentacao'), { maxAge: '1d' }));
app.get('/favicon.ico', (req, res) => res.redirect(301, '/img/icone.png'));
app.use(express.urlencoded({ extended: false }));

app.use(session({
  store: new PgSession({ pool, tableName: 'session' }),
  secret: process.env.SESSION_SECRET || 'defina-SESSION_SECRET-no-env',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    maxAge: 1000 * 60 * 60 * 10, // 10 horas
  },
}));

// Disponibiliza os helpers e a mensagem "flash" em todas as telas
app.use((req, res, next) => {
  Object.assign(res.locals, helpers);
  res.locals.voalleAtiva = voalle.estaConfigurada();
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  res.locals.caminho = req.path;
  next();
});

app.use(carregarUsuario);
// Formulários com imagens (multipart) precisam ser lidos antes da checagem de CSRF.
// O .zip do backup e o modelo de apresentação têm leitor próprio na rota (e mandam o CSRF no cabeçalho).
app.use((req, res, next) => (['/admin/backup/restaurar', '/apresentacoes/modelos'].includes(req.path) ? next() : receberImagens(req, res, next)));
app.use(csrf);

// Contador e últimas notificações para o sino do topo
app.use(async (req, res, next) => {
  res.locals.notifQtd = 0;
  res.locals.notifRecentes = [];
  res.locals.notifUltima = 0; // maior id das notificações do usuário: o navegador avisa só as que chegarem depois
  res.locals.cadastrosPendentes = 0; // pedidos de cadastro aguardando aprovação (só para quem tem a função Usuários)
  if (req.usuario && req.method === 'GET' && !req.path.startsWith('/anexos/') && !/^\/(apresentacoes|apresentacao)\/[^/]+\/foto\//.test(req.path) && req.path !== '/notificacoes/contagem' && req.path !== '/avisos') {
    [res.locals.notifQtd, res.locals.notifRecentes, res.locals.cadastrosPendentes, res.locals.notifUltima] = await Promise.all([
      contarNaoLidas(req.usuario.id),
      listarNotificacoes(req.usuario.id, { somenteNaoLidas: true, limite: 6 }),
      helpers.temFuncao(req.usuario, 'admin.usuarios') ? cadastros.contarPendentes() : 0,
      ultimaNotificacao(req.usuario.id),
    ]);
  }
  next();
});

// Lembrete de manutenção (função Manutenção): faixa na área Administração e, logo depois de entrar, o modal com as instruções
app.use(async (req, res, next) => {
  res.locals.manutencao = null;
  if (req.usuario && helpers.temFuncao(req.usuario, 'admin.manutencao') && req.method === 'GET') {
    const sit = await manutencao.situacao(req.usuario);
    // Só a navegação de página (Accept: text/html) consome o aviso do login; fetch e imagens não
    const pagina = (req.headers.accept || '').includes('text/html');
    if (sit && sit.pendente) res.locals.manutencao = { ...sit, abrir: pagina && !!req.session.avisoManutencao };
    if (pagina && req.session.avisoManutencao) delete req.session.avisoManutencao;
  }
  next();
});

app.use('/', require('./routes/auth'));
app.use('/demandas', exigirLogin, require('./routes/demandas'));
app.use('/painel', exigirLogin, require('./routes/painel'));
app.use('/voalle', exigirLogin, require('./routes/voalle'));
app.use('/admin', exigirLogin, require('./routes/admin'));
app.use('/notificacoes', exigirLogin, require('./routes/notificacoes'));
app.use('/avisos', exigirLogin, require('./routes/avisos'));
app.use('/agenda', exigirLogin, exigirFuncao('agenda'), require('./routes/agenda'));
app.use('/organizacao', exigirLogin, exigirFuncao('organizacao'), require('./routes/organizacao'));
app.use('/apresentacoes', exigirLogin, exigirFuncao('apresentacoes'), require('./routes/apresentacoes'));
app.use('/anexos', exigirLogin, require('./routes/anexos'));
app.use('/formularios', exigirLogin, exigirFuncao('formularios'), require('./routes/formularios'));
// Formulário público (link /f/<token>): sem login, a menos que o formulário exija
app.use('/f', require('./routes/formulario-publico'));
// Link público de uma apresentação (/apresentacao/<token>): sem login, só com o link ligado por quem criou
app.use('/apresentacao', require('./routes/apresentacao-publica'));

app.get('/', exigirLogin, (req, res) => {
  res.redirect(helpers.telaInicial(req.usuario));
});

app.use((req, res) => {
  res.status(404).render('erro', { titulo: 'Página não encontrada', mensagem: 'O endereço acessado não existe.' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  // O erro pode acontecer antes de a sessão e o usuário serem lidos: a página de erro precisa das variáveis mesmo assim
  Object.assign(res.locals, helpers, { usuario: res.locals.usuario || null, flash: null, caminho: req.path });
  res.status(500).render('erro', { titulo: 'Erro interno', mensagem: 'Algo deu errado. Tente novamente.' });
});

module.exports = app;
