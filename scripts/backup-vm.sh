#!/bin/sh
# Backup diário do Mais System no servidor: o .zip completo (banco + imagens, o mesmo da tela
# Administração > Backup) e uma cópia do .env.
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
docker compose exec -T app node scripts/backup.js > "$DESTINO/backup-$DIA.zip.parcial"
[ -s "$DESTINO/backup-$DIA.zip.parcial" ] || { echo "$(date '+%F %T') ERRO: backup vazio"; exit 1; }
mv "$DESTINO/backup-$DIA.zip.parcial" "$DESTINO/backup-$DIA.zip"

cp .env "$DESTINO/env-$DIA"

chmod 600 "$DESTINO"/backup-* "$DESTINO"/env-*
if [ -n "$DONO" ]; then chown -R "$DONO:" "$DESTINO"; fi

# Apaga os antigos (inclui banco-*/anexos-*, do formato anterior à v1.39.0)
find "$DESTINO" -maxdepth 1 -type f \( -name 'backup-*' -o -name 'banco-*' -o -name 'anexos-*' -o -name 'env-*' \) -mtime +"$DIAS" -delete

echo "$(date '+%F %T') ok: $(du -sh "$DESTINO/backup-$DIA.zip" | cut -f1) em $DESTINO/backup-$DIA.zip"
