#!/usr/bin/env bash
# Development/operations helper. Configure a secure secret outside the repo.
# Run from an authorized host with PostgreSQL 17 tools. Never print the DB URL.
set -euo pipefail
umask 077
: "${STOCK_PHONE_DATABASE_URL:?Set database URL in secret environment}"
: "${STOCK_PHONE_BACKUP_DIR:?Set encrypted backup destination}"
mkdir -p -- "$STOCK_PHONE_BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
out="$STOCK_PHONE_BACKUP_DIR/stock-phone-v2-$stamp.dump"
tmp="$out.tmp"
trap 'rm -f -- "$tmp"' EXIT
pg_dump --dbname="$STOCK_PHONE_DATABASE_URL" --format=custom --schema=stock_v2 --file="$tmp" --no-owner --no-privileges
pg_restore --list "$tmp" >/dev/null
mv -- "$tmp" "$out"
(cd "$STOCK_PHONE_BACKUP_DIR" && sha256sum "$(basename "$out")" > "$(basename "$out").sha256")
printf 'Backup schema stock_v2 created: %s\n' "$out"
