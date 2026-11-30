#!/bin/sh
# Daily backup, 14-day retention. Cron: 0 2 * * * cd /opt/mipro && ./scripts/backup.sh
set -e; . ./.env; mkdir -p backups
docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" | gzip > "backups/mipro_$(date +%F).sql.gz"
find backups -name 'mipro_*.sql.gz' -mtime +14 -delete
