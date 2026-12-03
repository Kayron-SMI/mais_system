require('dotenv').config();
const os = require('os');
const app = require('./app');
const { iniciarAvisosPrazo } = require('./services/prazos');
const { iniciarMonitorServidor } = require('./services/saude');

const porta = Number(process.env.PORT) || 4000;
// HOST vazio = escuta em todas as interfaces (acessível pela rede).
// Use HOST=127.0.0.1 para aceitar só conexões desta máquina.
const host = process.env.HOST || undefined;

app.listen(porta, host, () => {
  iniciarAvisosPrazo(); // notifica prazos próximos/vencidos a cada 30 min
  iniciarMonitorServidor(); // mede disco/memória a cada hora e alerta os administradores antes do limite
  console.log(`Mais System rodando em http://localhost:${porta}`);
  if (process.env.RODANDO_NO_DOCKER) {
    // Dentro do contêiner os IPs são internos; o endereço real é o APP_URL
    if (process.env.APP_URL) console.log(`Endereço configurado (APP_URL): ${process.env.APP_URL}`);
  } else if (!host || host === '0.0.0.0' || host === '::') {
    for (const lista of Object.values(os.networkInterfaces())) {
      for (const ip of lista || []) {
        if (ip.family === 'IPv4' && !ip.internal && !ip.address.startsWith('169.254')) {
          console.log(`Na rede: http://${ip.address}:${porta}`);
        }
      }
    }
  }
});
