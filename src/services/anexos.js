// Imagens anexadas a comentários, apontamentos e andamentos.
// Recebimento (multer) + validação do conteúdo real do arquivo + gravação no banco.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const DIR = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads'));
fs.mkdirSync(DIR, { recursive: true });

const MAX_ARQUIVOS = 10;
const MAX_MB = Number(process.env.UPLOAD_MAX_MB) || 8;

const EXTENSOES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp' };

// Confere a "assinatura" do arquivo: o conteúdo precisa ser mesmo uma imagem do tipo declarado
function assinaturaValida(caminho, mime) {
  const fd = fs.openSync(caminho, 'r');
  const b = Buffer.alloc(12);
  fs.readSync(fd, b, 0, 12, 0);
  fs.closeSync(fd);
  switch (mime) {
    case 'image/jpeg': return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case 'image/png': return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case 'image/gif': return b.subarray(0, 4).toString('ascii') === 'GIF8';
    case 'image/webp': return b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP';
    default: return false;
  }
}

const upload = multer({
  storage: multer.diskStorage({
    destination: DIR,
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + (EXTENSOES[file.mimetype] || '')),
  }),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: MAX_ARQUIVOS, fields: 40 },
  fileFilter: (req, file, cb) => {
    if (EXTENSOES[file.mimetype]) return cb(null, true);
    const err = new Error(`"${file.originalname}" não é uma imagem aceita (JPG, PNG, GIF ou WEBP).`);
    err.code = 'TIPO_INVALIDO';
    cb(err);
  },
}).array('imagens', MAX_ARQUIVOS);

function apagar(arquivos) {
  for (const f of arquivos || []) fs.unlink(f.path, () => {});
}

const MENSAGENS = {
  LIMIT_FILE_SIZE: `Cada imagem pode ter no máximo ${MAX_MB} MB.`,
  LIMIT_FILE_COUNT: `Envie no máximo ${MAX_ARQUIVOS} imagens por vez.`,
  LIMIT_UNEXPECTED_FILE: `Envie no máximo ${MAX_ARQUIVOS} imagens por vez.`,
};

// Middleware global: só age em formulários multipart de usuários logados.
// Arquivos não aproveitados pela rota são apagados ao fim da resposta.
function receberImagens(req, res, next) {
  if (!req.is('multipart/form-data')) return next();
  if (!req.usuario) return res.status(403).render('erro', { titulo: 'Acesso negado', mensagem: 'Entre no sistema para enviar arquivos.' });
  res.on('finish', () => apagar((req.files || []).filter((f) => !f.aproveitado)));
  upload(req, res, (err) => {
    if (err) {
      req.erroUpload = MENSAGENS[err.code] || err.message;
      req.files = req.files || [];
    }
    next();
  });
}

// Valida e grava as imagens do evento. legendas: { 0: 'texto', 1: 'texto' } na mesma ordem dos arquivos.
async function salvarAnexos(executor, { eventoId, demandaId, arquivos, body }) {
  let ordem = 0;
  for (const [i, f] of (arquivos || []).entries()) {
    if (!assinaturaValida(f.path, f.mimetype)) {
      const err = new Error(`"${f.originalname}" não é uma imagem válida.`);
      err.erroValidacao = true;
      throw err;
    }
    const legenda = String((body && body[`legenda_${i}`]) || '').trim().slice(0, 500) || null;
    await executor.query(
      `INSERT INTO anexos (evento_id, demanda_id, arquivo, nome_original, mime, tamanho, legenda, ordem)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [eventoId, demandaId, path.basename(f.path), String(f.originalname).slice(0, 200), f.mimetype, f.size, legenda, ordem++]
    );
    f.aproveitado = true;
  }
}

// Confere as imagens ANTES de gravar qualquer coisa (para devolver o erro sem criar o evento)
function validarImagens(req) {
  if (req.erroUpload) return req.erroUpload;
  for (const f of req.files || []) {
    if (!assinaturaValida(f.path, f.mimetype)) return `"${f.originalname}" não é uma imagem válida.`;
  }
  return null;
}

function caminhoArquivo(arquivo) {
  return path.join(DIR, path.basename(arquivo));
}

module.exports = { receberImagens, salvarAnexos, validarImagens, caminhoArquivo, MAX_ARQUIVOS, MAX_MB, DIR };
