# Operations Scripts

## Daily Postgres-to-R2 Backup

`scripts/backup-postgres.sh` dumps Postgres from the running Docker Compose container, verifies the gzipped archive, uploads it to R2 under `backups/plano-<YYYYMMDDTHHMMSSZ>.sql.gz`, and prunes backups older than 14 days (never touching `library/`).

### Install daily cron job (`/opt/plano`)

Add a daily 03:00 UTC cron entry (`crontab -e`):

```cron
0 3 * * * /opt/plano/scripts/backup-postgres.sh >> /var/log/plano-backup.log 2>&1
```

### Manual run & dry-run test

```bash
# Test pg_dump + gzip verification without uploading to R2
/opt/plano/scripts/backup-postgres.sh --dry-run

# Run a full backup and 14-day retention prune immediately
/opt/plano/scripts/backup-postgres.sh
```

### Restore from an R2 backup

1. Download the desired `backups/plano-*.sql.gz` object from Cloudflare R2 to the VPS (e.g., `/tmp/backup.sql.gz`).
2. Load database credentials from `/opt/plano/.env` and restore into the `postgres` container:

```bash
cd /opt/plano
set -a; source .env; set +a
gunzip -c /tmp/backup.sql.gz | docker compose -f docker-compose.prod.yml exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"
rm -f /tmp/backup.sql.gz
```
