#!/usr/bin/env bash
# Deploy the web bundle to production.
#
# Frontend only: it builds locally and syncs dist/ to the nginx root. The API
# is deployed separately by server/deploy.sh.
#
# Usage, from web/:   ./deploy.sh
set -euo pipefail

KEY="${BILIMDON_VPS_KEY:-$HOME/.ssh/bilimdon_vps_key}"
# No default: the deploy target is infrastructure, not source. Set
# BILIMDON_VPS_HOST (and BILIMDON_VPS_KEY) in your shell.
HOST="${BILIMDON_VPS_HOST:?set BILIMDON_VPS_HOST, e.g. root@203.0.113.10}"
REMOTE=/var/www/bilimdan.uz
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ -n "$(git -C "$HERE" status --porcelain -- "$HERE")" ]; then
  echo "REFUSING: web/ has uncommitted changes — deploy what is committed, so"
  echo "the served bundle can always be traced back to a commit."
  git -C "$HERE" status --short -- "$HERE"
  exit 1
fi

echo "→ deploying $(git -C "$HERE" rev-parse --short HEAD) ($(git -C "$HERE" branch --show-current))"

echo "→ building"
cd "$HERE"
./node_modules/.bin/tsc -b
./node_modules/.bin/vite build

echo "→ syncing dist/ to $HOST:$REMOTE"
# --delete so a renamed hashed asset does not linger; index.html last is not
# worth arranging here because nginx serves from a single directory and the
# window is milliseconds.
#
# media/ is excluded from the delete: the introduction videos live on the
# server and are uploaded, not built, so without this every deploy would erase
# them and /video would go dark until someone re-uploaded.
rsync -az --delete --exclude 'media/' -e "ssh -i $KEY -o BatchMode=yes" "$HERE/dist/" "$HOST:$REMOTE/"

echo "→ checking what the site serves"
curl -fsS -o /dev/null -w '  https://bilimdan.uz  %{http_code}\n' https://bilimdan.uz/
echo "→ deployed"
