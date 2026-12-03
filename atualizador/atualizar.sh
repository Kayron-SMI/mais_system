#!/bin/sh
# Atualizador automático do Mais System.
# A cada ATUALIZAR_INTERVALO segundos, consulta o GitHub. Se o ramo ATUALIZAR_RAMO tiver commit novo:
#   1. baixa (git merge --ff-only, nunca sobrescreve alteração local);
#   2. reconstrói e reinicia o banco e a aplicação (docker compose up -d --build db app).
# O esquema do banco é aplicado sozinho quando a aplicação reinicia. Os dados ficam nos volumes.
# Não atualiza (e avisa no log) se houver alteração local não commitada, commit local que não está no GitHub
# ou se a pasta estiver em outro ramo.
set -u
cd /projeto || exit 1

INTERVALO="${ATUALIZAR_INTERVALO:-120}"
RAMO="${ATUALIZAR_RAMO:-main}"
PENDENTE=/tmp/reconstrucao-pendente

AVISADO=/tmp/ultimo-aviso

log() { echo "[$(date '+%d/%m/%Y %H:%M:%S')] $*"; }
# Avisa uma vez só por situação (não repete o mesmo aviso a cada verificação). Uso: avisar chave mensagem
avisar() {
  [ "$(cat "$AVISADO" 2>/dev/null)" = "$1" ] && return 1
  echo "$1" >"$AVISADO"
  shift
  log "$*"
}
versao() { sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' package.json | head -1; }

git config --global --add safe.directory /projeto
# Caminho real desta pasta na máquina (o "." do compose, visto daqui de dentro, seria /projeto):
# usado quando o atualizador se recria, para montar a pasta certa
ORIGEM=$(docker inspect "$(hostname)" --format '{{range .Mounts}}{{if eq .Destination "/projeto"}}{{.Source}}{{end}}{{end}}' 2>/dev/null)
[ -n "$ORIGEM" ] && PASTA_PROJETO="$ORIGEM"
export PASTA_PROJETO="${PASTA_PROJETO:-}"
if [ ! -f /projeto/docker-compose.yml ]; then
  log "ERRO: a pasta do projeto não está montada em /projeto. Rode 'docker compose up -d --build' na pasta do projeto."
  sleep 600; exit 1
fi
# Pasta clonada no Windows (arquivos com CRLF): mesma conversão de fim de linha do Git for Windows,
# senão o git daqui de dentro enxerga todos os arquivos como alterados.
if head -c 4096 package.json | grep -q "$(printf '\r')"; then git config core.autocrlf true; fi
# Repositório privado: token de leitura (opcional)
if [ -n "${ATUALIZAR_GIT_TOKEN:-}" ]; then
  export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.extraHeader
  GIT_CONFIG_VALUE_0="Authorization: Basic $(printf 'x-access-token:%s' "$ATUALIZAR_GIT_TOKEN" | base64 | tr -d '\n')"
  export GIT_CONFIG_VALUE_0
fi

reconstruir() {
  log "Reconstruindo o sistema (versão $(versao), commit $(git rev-parse --short HEAD))..."
  if docker compose up -d --build db app; then
    rm -f "$PENDENTE"
    docker image prune -f >/dev/null 2>&1
    log "Atualizado: versão $(versao), commit $(git rev-parse --short HEAD)."
  else
    touch "$PENDENTE"
    log "ERRO ao reconstruir. O sistema continua na versão anterior; nova tentativa em ${INTERVALO}s."
  fi
}

verificar() {
  if ! git fetch --quiet origin "$RAMO" 2>/tmp/erro-fetch; then
    avisar "fetch" "Não foi possível consultar o GitHub: $(tr '\n' ' ' </tmp/erro-fetch)"
    return
  fi
  [ -f "$PENDENTE" ] && { reconstruir; return; }
  LOCAL=$(git rev-parse HEAD)
  REMOTO=$(git rev-parse "origin/$RAMO")
  [ "$LOCAL" = "$REMOTO" ] && { rm -f "$AVISADO"; return; }
  ATUAL=$(git rev-parse --abbrev-ref HEAD)
  if [ "$ATUAL" != "$RAMO" ]; then avisar "ramo:$REMOTO" "A pasta está no ramo '$ATUAL' (esperado '$RAMO'): atualização pulada."; return; fi
  if git merge-base --is-ancestor "$REMOTO" HEAD; then return; fi # local à frente (commit ainda não enviado): nada a baixar
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    if avisar "sujo:$REMOTO" "Há alterações locais não commitadas na pasta do servidor: atualização pulada (desfaça com 'git checkout -- .' ou commite). Arquivos:"; then
      git status --short --untracked-files=no | head -20
    fi
    return
  fi
  if ! git merge-base --is-ancestor HEAD "$REMOTO"; then
    avisar "divergente:$REMOTO" "A pasta do servidor tem commits que não estão no GitHub: atualização pulada (resolva com git pull manual)."
    return
  fi
  log "Versão nova no GitHub: $(git log -1 --format='%h %s' "$REMOTO")"
  if ! git merge --ff-only --quiet "$REMOTO"; then log "Falha ao baixar a versão nova (git merge)."; return; fi
  reconstruir
  # O próprio atualizador mudou: um container temporário o recria (ele não consegue se substituir enquanto roda)
  if ! git diff --quiet "$LOCAL" "$REMOTO" -- atualizador docker-compose.yml; then
    log "O atualizador mudou nesta versão: reiniciando o atualizador em alguns segundos."
    docker compose run -d --rm --no-deps atualizador sh -c 'cd /projeto && sleep 5 && docker compose up -d --build atualizador' >/dev/null
  fi
}

log "Atualizador iniciado: ramo '$RAMO', verificação a cada ${INTERVALO}s. Versão atual: $(versao), commit $(git rev-parse --short HEAD)."
while true; do
  verificar
  sleep "$INTERVALO"
done
