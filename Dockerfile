FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production \
    RODANDO_NO_DOCKER=1

# Backup e restauração (Administração > Backup): ferramentas do PostgreSQL 17 (mesma versão do banco) e zip
RUN apk add --no-cache postgresql17-client zip unzip

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# Pastas das imagens anexadas e das cópias feitas antes de restaurar (volumes "anexos" e "backups" no docker-compose)
RUN mkdir -p /app/uploads /app/backups && chown node:node /app/uploads /app/backups

USER node
EXPOSE 4000

# A cada início: aplica o esquema (idempotente), carrega os cadastros (sem duplicar) e sobe o servidor
CMD ["sh", "-c", "node scripts/db-schema.js && node scripts/db-seed.js && node src/server.js"]
