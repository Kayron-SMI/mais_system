// Exibe uma imagem anexada, conferindo se o usuário pode ver a demanda (e o evento, se for interno)
const express = require('express');
const fs = require('fs');
const db = require('../db');
const { caminhoArquivo } = require('../services/anexos');
const { podeAtender, podeAcompanhar, veInternos, inteiro } = require('../helpers');

const router = express.Router();

router.get('/:id', async (req, res) => {
  const id = inteiro(req.params.id);
  const { rows } = await db.query(
    `SELECT a.arquivo, a.mime, a.nome_original, e.interno, d.solicitante_id, d.equipe_id,
            d.responsavel_id, d.sem_solicitante, d.solicitante_externo
       FROM anexos a JOIN eventos e ON e.id = a.evento_id JOIN demandas d ON d.id = a.demanda_id
      WHERE a.id = $1 AND d.excluida_em IS NULL`,
    [id]
  );
  const a = rows[0];
  if (!a) return res.status(404).send('Imagem não encontrada.');
  // Equipe da demanda: tudo. Solicitante e quem acompanha ("Ver todas as demandas"): só eventos não internos,
  // a menos que quem acompanha tenha também "Ver e registrar apontamentos internos"
  const equipe = podeAtender(req.usuario, a);
  const dono = a.solicitante_id === req.usuario.id;
  const permitido = a.interno ? veInternos(req.usuario, a) : equipe || dono || podeAcompanhar(req.usuario, a);
  if (!permitido) return res.status(403).send('Acesso negado.');

  const caminho = caminhoArquivo(a.arquivo);
  if (!fs.existsSync(caminho)) return res.status(404).send('Arquivo não encontrado no servidor.');
  res.set({
    'Content-Type': a.mime,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
    'Cache-Control': 'private, max-age=86400',
    'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.nome_original)}`,
  });
  fs.createReadStream(caminho).pipe(res);
});

module.exports = router;
