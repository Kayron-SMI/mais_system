FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production \
    RODANDO_NO_DOCKER=1

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# Pasta das imagens anexadas (montada no volume "anexos" pelo docker-compose)
RUN mkdir -p /app/uploads && chown node:node /app/uploads

USER node
EXPOSE 4000

# A cada início: aplica o esquema (idempotente), carrega os cadastros (sem duplicar) e sobe o servidor
CMD ["sh", "-c", "node scripts/db-schema.js && node scripts/db-seed.js && node src/server.js"]
