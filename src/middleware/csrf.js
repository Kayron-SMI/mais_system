const crypto = require('crypto');

// Proteção simples contra CSRF: todo formulário POST precisa enviar o campo _csrf da sessão.
function csrf(req, res, next) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  res.locals.csrfToken = req.session.csrf;

  if (req.method === 'POST') {
    const enviado = (req.body && req.body._csrf) || req.get('x-csrf-token');
    if (enviado !== req.session.csrf) {
      return res.status(403).render('erro', {
        titulo: 'Formulário expirado',
        mensagem: 'Recarregue a página e tente novamente.',
      });
    }
  }
  next();
}

module.exports = csrf;
