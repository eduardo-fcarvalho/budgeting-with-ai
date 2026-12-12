#!/bin/bash
set -euo pipefail
umask 077

if [[ $# -eq 1 ]]; then
    tmp=$(mktemp -d)
    trap 'rm -rf -- "$tmp"' EXIT
    if ! PGHOST=127.0.0.1 PGUSER="$POSTGRES_USER" PGDATABASE="$POSTGRES_DB" \
        PGPASSWORD="$POSTGRES_PASSWORD" /app/backup.sh "$tmp/diario.dump" >/dev/null 2>&1; then
        echo 'Falha ao gerar o backup do PostgreSQL.' >&2
        exit 1
    fi
    if ! age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" \
        --output "$tmp/diario.dump.age" "$tmp/diario.dump" >/dev/null 2>&1; then
        echo 'Falha ao criptografar o backup.' >&2
        exit 1
    fi
    if ! rclone copyto --no-traverse --ignore-existing --transfers 1 --checkers 1 \
        --buffer-size 0 --b2-chunk-size 5M "$tmp/diario.dump.age" \
        "${BACKUP_DEST%/}/diario-$1.dump.age" >/dev/null 2>&1; then
        echo 'Falha ao enviar o backup ao armazenamento externo.' >&2
        exit 1
    fi
    exit 0
fi

until curl --fail --silent --max-time 3 --output /dev/null "http://127.0.0.1:${PORT:-8080}/readyz"; do
    sleep 5
done

state=/data/.ultimo-backup
while true; do
    day=$(date -u +%F)
    if [[ ! -f "$state" || $(cat "$state") != "$day" ]]; then
        if timeout --kill-after=5s 3m "$0" "$day"; then
            printf '%s\n' "$day" > "$state.tmp"
            mv "$state.tmp" "$state"
            echo "Backup diário confirmado em $day (UTC)."
        else
            echo 'Backup diário pendente. Nova tentativa em 15 minutos.' >&2
        fi
    fi
    sleep 900
done
