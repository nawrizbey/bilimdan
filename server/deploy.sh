#!/usr/bin/env bash
# Deploy the server package to production.
#
# Backend only: it syncs server/ to /opt/bilimdon/server, builds there, and
# restarts bilimdon.service. The web bundle is deployed separately.
#
# It takes a database backup first and never runs `prisma migrate dev`,
# `db push` or a seed — the only schema change it will make is applying
# migrations that are already committed.
#
# Usage, from server/:   ./deploy.sh
set -euo pipefail

KEY="${BILIMDON_VPS_KEY:-$HOME/.ssh/bilimdon_vps_key}"
# No default: the deploy target is infrastructure, not source. Set
# BILIMDON_VPS_HOST (and BILIMDON_VPS_KEY) in your shell.
HOST="${BILIMDON_VPS_HOST:?set BILIMDON_VPS_HOST, e.g. root@203.0.113.10}"
REMOTE=/opt/bilimdon/server
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ -n "$(git -C "$HERE" status --porcelain -- "$HERE")" ]; then
  echo "REFUSING: server/ has uncommitted changes — deploy what is committed, so"
  echo "the running code can always be traced back to a commit."
  git -C "$HERE" status --short -- "$HERE"
  exit 1
fi

echo "→ deploying $(git -C "$HERE" rev-parse --short HEAD) ($(git -C "$HERE" branch --show-current))"

echo "→ backing up the database"
ssh -i "$KEY" -o BatchMode=yes "$HOST" '/opt/bilimdon/backup.sh && ls -t /opt/backups/bilimdon | head -1'

echo "→ syncing source"
rsync -az --delete \
  -e "ssh -i $KEY -o BatchMode=yes" \
  --exclude node_modules --exclude dist --exclude '.env' --exclude '*.tsbuildinfo' \
  "$HERE/" "$HOST:$REMOTE/"

ssh -i "$KEY" -o BatchMode=yes "$HOST" "bash -s" <<'REMOTE_SCRIPT'
set -euo pipefail
cd /opt/bilimdon/server

npm ci --silent
npx prisma generate >/dev/null
npx prisma migrate deploy

npm run build

systemctl restart bilimdon
sleep 2
systemctl is-active --quiet bilimdon || { echo "service did not come back up"; journalctl -u bilimdon -n 30 --no-pager; exit 1; }
curl -fsS localhost:4000/api/health && echo
REMOTE_SCRIPT

echo "→ deployed"
