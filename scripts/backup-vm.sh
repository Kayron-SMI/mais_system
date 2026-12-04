#!/bin/sh
# Backup do Mais System no servidor: banco (.dump), imagens anexadas (.tgz) e cópia do .env.
# Roda como root, a partir de qualquer pasta:  sudo sh /caminho/do/projeto/scripts/backup-vm.sh
# Configuração no .env: BACKUP_DESTINO, BACKUP_DONO, BACKUP_DIAS (README, seção 12).
set -eu

PROJETO=$(cd "$(dirname "$0")/.." && pwd)
cd "$PROJETO"

ler() { grep -E "^$1=" .env 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d '\r"' || true; }
DESTINO=${BACKUP_DESTINO:-$(ler BACKUP_DESTINO)}; DESTINO=${DESTINO:-/var/backups/mais-system}
DONO=${BACKUP_DONO:-$(ler BACKUP_DONO)}
DIAS=${BACKUP_DIAS:-$(ler BACKUP_DIAS)}; DIAS=${DIAS:-30}
DIA=$(date +%F)

umask 077
mkdir -p "$DESTINO"
chmod 700 "$DESTINO"

# Grava em .parcial e só renomeia no fim: quem baixa os backups nunca pega um arquivo pela metade
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc mi_pedidos' > "$DESTINO/banco-$DIA.dump.parcial"
[ -s "$DESTINO/banco-$DIA.dump.parcial" ] || { echo "$(date '+%F %T') ERRO: backup do banco vazio"; exit 1; }
mv "$DESTINO/banco-$DIA.dump.parcial" "$DESTINO/banco-$DIA.dump"

docker compose exec -T app tar czf - -C /app/uploads . > "$DESTINO/anexos-$DIA.tgz.parcial"
mv "$DESTINO/anexos-$DIA.tgz.parcial" "$DESTINO/anexos-$DIA.tgz"

cp .env "$DESTINO/env-$DIA"

chmod 600 "$DESTINO"/banco-* "$DESTINO"/anexos-* "$DESTINO"/env-*
if [ -n "$DONO" ]; then chown -R "$DONO:" "$DESTINO"; fi

find "$DESTINO" -maxdepth 1 -type f \( -name 'banco-*' -o -name 'anexos-*' -o -name 'env-*' \) -mtime +"$DIAS" -delete

echo "$(date '+%F %T') ok: $(du -sh "$DESTINO/banco-$DIA.dump" | cut -f1) banco, $(du -sh "$DESTINO/anexos-$DIA.tgz" | cut -f1) anexos, em $DESTINO"
