#!/usr/bin/env bash
# Verify the server package on the VPS instead of locally.
#
# Why this exists: this machine's copy of the repo lives on an NTFS partition
# whose driver has wedged `server/node_modules/.prisma/client` — reading it, or
# `rm -rf`-ing it, hangs forever, so `prisma generate`, `tsc` and `npm test` all
# fail locally and only a remount or reboot fixes it. The VPS has a working
# toolchain (prisma generate takes under a second there), so verification runs
# there against an ISOLATED scratch database.
#
# What it touches: /root/bilimdon-dev and the `bilimdon_dev` database. It never
# touches /opt/bilimdon/server (the deployed app) or the `bilimdon` database
# (production data), and never restarts the production service.
#
# Usage, from server/:   ./verify-remote.sh
set -euo pipefail

KEY="${BILIMDON_VPS_KEY:-$HOME/.ssh/bilimdon_vps_key}"
# No default: the deploy target is infrastructure, not source. Set
# BILIMDON_VPS_HOST (and BILIMDON_VPS_KEY) in your shell.
HOST="${BILIMDON_VPS_HOST:?set BILIMDON_VPS_HOST, e.g. root@203.0.113.10}"
REMOTE=/root/bilimdon-dev
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "→ syncing source to $HOST:$REMOTE"
rsync -az --delete \
  -e "ssh -i $KEY -o BatchMode=yes" \
  --exclude node_modules --exclude dist --exclude '.env' --exclude '*.tsbuildinfo' \
  "$HERE/" "$HOST:$REMOTE/"

ssh -i "$KEY" -o BatchMode=yes "$HOST" "bash -s" <<'REMOTE_SCRIPT'
set -euo pipefail
cd /root/bilimdon-dev

# The dev .env is written once by hand and deliberately excluded from the
# rsync above, so a synced-over .env can never point this at production.
grep -q 'bilimdon_dev' .env || { echo "REFUSING: /root/bilimdon-dev/.env is not pointed at the scratch database"; exit 1; }

npm ci --silent >/dev/null 2>&1
npx prisma generate >/dev/null 2>&1

fail=0
run () { printf '%-22s' "$1"; shift; if "$@" >/tmp/verify.log 2>&1; then echo "ok"; else echo "FAILED"; tail -25 /tmp/verify.log; fail=1; fi; }

run "typecheck (build)"   npx tsc --noEmit
run "typecheck (tests)"   npx tsc --noEmit -p tsconfig.test.json
run "typecheck (scripts)" npx tsc --noEmit -p scripts/tsconfig.json
run "migrations"          npx prisma migrate deploy
run "content check"       npm run check:content

printf '%-22s' "unit tests"
if npm test >/tmp/test.log 2>&1; then
  grep -E '^# (tests|pass|fail)' /tmp/test.log | tr '\n' ' '; echo
else
  echo "FAILED"; grep -E '^not ok|^# (tests|pass|fail)' /tmp/test.log | head -30; fail=1
fi

exit $fail
REMOTE_SCRIPT
