#!/usr/bin/env bash
# Cópia diária do banco do Vértice (o Atlas M0 não tem backup nenhum). Roda pelo vertice-backup.timer.
# Grava /var/lib/vertice-backup/vertice-AAAA-MM-DD.archive.gz e guarda 14 dias (~140 MB cada).
# Restaurar (CUIDADO: escreve no banco do MONGO_URI): mongorestore --uri "$MONGO_URI" --gzip --archive=ARQUIVO --drop
set -euo pipefail
[ -n "${MONGO_URI:-}" ] || { echo 'MONGO_URI ausente em /etc/vertice.env'; exit 1; }
dir=/var/lib/vertice-backup
dia="$(TZ=America/Sao_Paulo date +%F)"
final="$dir/vertice-$dia.archive.gz"
parcial="$final.parcial"
# Lê do secundário quando houver: o backup não disputa com o app no primário.
mongodump --uri="$MONGO_URI" --readPreference=secondaryPreferred --gzip --archive="$parcial" --quiet
# Só vira backup "de verdade" se terminou: um dump pela metade nunca substitui o do dia.
mv "$parcial" "$final"
find "$dir" -name 'vertice-*.archive.gz' -mtime +14 -delete
find "$dir" -name '*.parcial' -delete
echo "Backup ok: $final ($(du -h "$final" | cut -f1))"
