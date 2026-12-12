#!/bin/bash
set -euo pipefail

: "${POSTGRES_PASSWORD:?Configure POSTGRES_PASSWORD}" \
  "${BACKUP_DEST:?Configure BACKUP_DEST}" \
  "${BACKUP_AGE_RECIPIENT:?Configure BACKUP_AGE_RECIPIENT}"

if ! mountpoint -q /data; then
    echo 'Monte um volume persistente em /data antes de iniciar.' >&2
    exit 1
fi

postgres_pid= java_pid= backup_pid=
shutdown() {
    trap '' TERM INT
    for pid in $backup_pid $java_pid; do
        kill -TERM "$pid" 2>/dev/null || true
    done
    if [[ -n "$postgres_pid" ]]; then
        kill -INT "$postgres_pid" 2>/dev/null || true
    fi
    wait || true
}
trap shutdown EXIT
trap 'exit 0' TERM INT

docker-entrypoint.sh postgres -c listen_addresses=127.0.0.1 &
postgres_pid=$!
until pg_isready -q -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"; do
    kill -0 "$postgres_pid" 2>/dev/null || { echo 'PostgreSQL encerrou durante a partida.' >&2; exit 1; }
    sleep 1
done

gosu 10001:10001 /opt/java/openjdk/bin/java -jar /app/app.jar &
java_pid=$!
/app/backup-daily.sh &
backup_pid=$!

wait -n "$postgres_pid" "$java_pid" "$backup_pid" || true
echo 'Um processo do Budgeting encerrou. Reiniciando a máquina.' >&2
exit 1
