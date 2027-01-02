#!/bin/bash
# Save the database and uploads to backups/, keeping the newest 30. Safe while the app is running.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
mkdir -p backups
docker exec casting-defects python -c "
import sqlite3
src = sqlite3.connect('/data/defects.db'); dst = sqlite3.connect('/data/backup.db')
src.backup(dst); dst.close()"
out="backups/casting-defects-$(date +%F-%H%M%S).tar.gz"
tar -czf "$out.part" --transform 's/^backup\.db$/defects.db/' -C data backup.db files
mv "$out.part" "$out"
ls -1t backups/casting-defects-*.tar.gz | tail -n +31 | xargs -r rm --
echo "Saved $out"
