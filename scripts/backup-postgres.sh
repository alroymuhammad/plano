#!/usr/bin/env bash
set -euo pipefail

DRY_RUN=false

for arg in "$@"; do
  case "$arg" in
    --dry-run)
      DRY_RUN=true
      ;;
    *)
      printf '[%s] ERROR: Unknown argument: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$arg" >&2
      printf 'Usage: %s [--dry-run]\n' "$0" >&2
      exit 1
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLANO_DIR="${PLANO_DIR:-$(cd "$SCRIPT_DIR/.." && pwd)}"
COMPOSE_FILE="${COMPOSE_FILE:-$PLANO_DIR/docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-$PLANO_DIR/.env}"
POSTGRES_SERVICE="${POSTGRES_SERVICE:-postgres}"
API_SERVICE="${API_SERVICE:-api}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

log() {
  printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

fail() {
  printf '[%s] ERROR: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2
  exit 1
}

load_env_file() {
  local env_file="$1"
  local line key value

  if [[ ! -f "$env_file" ]]; then
    return 0
  fi

  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"

    if [[ "$line" =~ ^[[:space:]]*(#|$) ]]; then
      continue
    fi

    if [[ "$line" =~ ^[[:space:]]*export[[:space:]]+(.+)$ ]]; then
      line="${BASH_REMATCH[1]}"
    fi

    if [[ "$line" =~ ^[[:space:]]*([A-Za-z_][A-Za-z0-9_]*)[[:space:]]*=(.*)$ ]]; then
      key="${BASH_REMATCH[1]}"
      value="${BASH_REMATCH[2]}"

      if [[ -n "${!key+x}" ]]; then
        continue
      fi

      value="${value#"${value%%[![:space:]]*}"}"

      if [[ "$value" =~ ^\"(.*)\"[[:space:]]*$ ]]; then
        value="${BASH_REMATCH[1]}"
      elif [[ "$value" =~ ^\'(.*)\'[[:space:]]*$ ]]; then
        value="${BASH_REMATCH[1]}"
      else
        value="${value%"${value##*[![:space:]]}"}"
      fi

      printf -v "$key" '%s' "$value"
      export "$key"
    fi
  done < "$env_file"
}

require_var() {
  local name="$1"

  if [[ -z "${!name:-}" ]]; then
    fail "Required environment variable $name is not set (checked environment and $ENV_FILE)"
  fi
}

TMP_FILE=""

cleanup() {
  if [[ -n "$TMP_FILE" && -e "$TMP_FILE" ]]; then
    rm -f "$TMP_FILE"
  fi
}

trap cleanup EXIT

load_env_file "$ENV_FILE"

if [[ ! -f "$COMPOSE_FILE" ]]; then
  fail "Compose file not found: $COMPOSE_FILE"
fi

if [[ ! "$RETENTION_DAYS" =~ ^[1-9][0-9]*$ ]]; then
  fail "RETENTION_DAYS must be a positive integer: $RETENTION_DAYS"
fi

require_var POSTGRES_USER
require_var POSTGRES_DB

if [[ "$DRY_RUN" != "true" ]]; then
  require_var R2_ACCOUNT_ID
  require_var R2_ACCESS_KEY_ID
  require_var R2_SECRET_ACCESS_KEY
  require_var R2_BUCKET
fi

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
R2_KEY="backups/plano-${TIMESTAMP}.sql.gz"
TMP_FILE="$(mktemp "${TMPDIR:-/tmp}/plano-backup-XXXXXX.sql.gz")"

log "Starting Postgres backup for database '$POSTGRES_DB' (target key: $R2_KEY)"

docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-acl \
  | gzip -9 > "$TMP_FILE"

if [[ ! -s "$TMP_FILE" ]]; then
  fail "Backup archive is empty"
fi

if ! gzip -t "$TMP_FILE"; then
  fail "Backup archive failed gzip integrity check"
fi

ARCHIVE_BYTES="$(wc -c < "$TMP_FILE" | tr -d '[:space:]')"
log "Verified gzip archive (${ARCHIVE_BYTES} bytes)"

if [[ "$DRY_RUN" == "true" ]]; then
  log "Dry run enabled; skipping R2 upload for $R2_KEY"
  exit 0
fi

log "Uploading $R2_KEY to R2 (retention: ${RETENTION_DAYS} days)"

docker compose -f "$COMPOSE_FILE" exec -T "$API_SERVICE" \
  pnpm --filter api backup:r2 --key "$R2_KEY" --retention-days "$RETENTION_DAYS" \
  < "$TMP_FILE"

log "Backup complete: $R2_KEY"
