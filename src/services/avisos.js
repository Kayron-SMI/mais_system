// Avisos de tela: o que aparece num modal no meio da tela, em qualquer página do sistema (public/js/avisos.js).
// Cada fonte devolve pendentes(usuario) -> [{ chave: '<tipo>-<id>', icone, titulo, mensagem, detalhe, rodape, link,
// linkRotulo, desativa }] e trata visto(usuarioId, id) ("Entendi") e, se houver, desativar(usuarioId, id).
const lembretes = require('./lembretes');
const agenda = require('./agenda');

const FONTES = { lembrete: lembretes, agenda };

async function pendentes(usuario) {
  const listas = await Promise.all(Object.values(FONTES).map((f) => f.pendentes(usuario)));
  return listas.flat();
}

// acao: 'visto' | 'desativar'. Devolve false se a chave não existe
async function responder(usuario, chave, acao) {
  const m = /^([a-z]+)-(\d{1,9})$/.exec(String(chave));
  const fonte = m && Object.prototype.hasOwnProperty.call(FONTES, m[1]) ? FONTES[m[1]] : null;
  if (!fonte || !['visto', 'desativar'].includes(acao) || !fonte[acao]) return false;
  await fonte[acao](usuario.id, Number(m[2]));
  return true;
}

module.exports = { pendentes, responder };
