// Lembrete de manutenção periódica do servidor para os administradores (tela Administração > Manutenção).
// A configuração (ligado, intervalo, pasta do projeto) vale para todos; o "Ignorar" é de cada admin
// (usuarios.manutencao_ignorada_em): o aviso volta quando passa o intervalo desde o último "Ignorar".
const db = require('../db');
const { temFuncao } = require('../helpers');

const PADRAO = { ativo: true, dias: 30, pasta: '/home/sistema/mais_system' };
const CHAVES = { ativo: 'manutencao_ativo', dias: 'manutencao_dias', pasta: 'manutencao_pasta' };
const DIA_MS = 24 * 60 * 60 * 1000;

let cache = null;

async function config() {
  if (cache) return cache;
  const { rows } = await db.query('SELECT chave, valor FROM configuracoes WHERE chave = ANY($1)', [Object.values(CHAVES)]);
  const valor = (k) => (rows.find((r) => r.chave === CHAVES[k]) || {}).valor;
  const dias = parseInt(valor('dias'), 10);
  cache = {
    ativo: valor('ativo') === undefined ? PADRAO.ativo : valor('ativo') === 'true',
    dias: dias >= 1 && dias <= 365 ? dias : PADRAO.dias,
    pasta: valor('pasta') || PADRAO.pasta,
  };
  return cache;
}

// Valida e grava; devolve a mensagem de erro (ou null)
async function salvar({ ativo, dias, pasta }) {
  const n = parseInt(dias, 10);
  if (!(n >= 1 && n <= 365)) return 'Informe um intervalo entre 1 e 365 dias.';
  const p = String(pasta || '').trim();
  if (!p.startsWith('/') || p.length > 200 || /[\s'"`$;&|<>\\]/.test(p)) {
    return 'Informe a pasta do projeto no servidor como caminho do Linux, sem espaços (ex.: /home/sistema/mais_system).';
  }
  const valores = { ativo: String(!!ativo), dias: String(n), pasta: p };
  for (const k of Object.keys(CHAVES)) {
    await db.query(
      `INSERT INTO configuracoes (chave, valor) VALUES ($1, $2)
       ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`,
      [CHAVES[k], valores[k]]
    );
  }
  cache = null;
  return null;
}

// Situação do lembrete para um usuário: null se não é admin ou se o lembrete está desligado
async function situacao(usuario) {
  if (!temFuncao(usuario, 'admin.manutencao')) return null;
  const cfg = await config();
  if (!cfg.ativo) return null;
  const ignorada = usuario.manutencao_ignorada_em ? new Date(usuario.manutencao_ignorada_em) : null;
  const proxima = ignorada ? new Date(ignorada.getTime() + cfg.dias * DIA_MS) : null;
  return { pendente: !proxima || proxima <= new Date(), ignorada, proxima, dias: cfg.dias, pasta: cfg.pasta };
}

async function ignorar(usuarioId) {
  await db.query('UPDATE usuarios SET manutencao_ignorada_em = now() WHERE id = $1', [usuarioId]);
}

module.exports = { config, salvar, situacao, ignorar, PADRAO };
