#!/usr/bin/env bash
#
# Install / update desktop-hue into ~/services/desktop-hue and run it under PM2.
#
# Idempotent: safe to re-run to deploy a new build. It preserves the target's
# .env (your ESP secrets) and the SQLite data dir (your scenes) across deploys.
#
#   ./releng/install.sh            # build from this repo, deploy, (re)start
#
# Requires: bun, pm2, rsync (all already present on this Pi).
set -euo pipefail

# --- paths -------------------------------------------------------------------
# Source = the app/ repo this script lives in (releng/.. = app root).
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="${DESKTOP_HUE_DIR:-$HOME/services/desktop-hue}"

echo "==> desktop-hue install"
echo "    source: $SRC"
echo "    target: $DEST"

command -v bun   >/dev/null || { echo "!! bun not found";   exit 1; }
command -v pm2   >/dev/null || { echo "!! pm2 not found";   exit 1; }
command -v rsync >/dev/null || { echo "!! rsync not found"; exit 1; }

# --- 1. build from source ----------------------------------------------------
# Build in the source tree so we ship compiled artifacts (shared/dist +
# client/dist). The server itself runs from TS via Bun, so no server build.
echo "==> building (bun install + turbo build)"
( cd "$SRC" && bun install && bun run build )

# --- 2. sync into the target -------------------------------------------------
# Exclude things the target owns or recreates:
#   server/.env       -> secrets; handled below (never clobber an edited one)
#   server/data       -> the SQLite db (your scenes) must survive redeploys
#   node_modules      -> reinstalled in the target (native bits, clean tree)
#   .git/.turbo/logs  -> dev-only cruft
mkdir -p "$DEST"
echo "==> syncing files"
rsync -a --delete \
  --exclude='.git/' \
  --exclude='.turbo/' \
  --exclude='node_modules/' \
  --exclude='server/.env' \
  --exclude='server/data/' \
  --exclude='*.log' \
  "$SRC"/ "$DEST"/

# --- 3. env (preserve secrets) ----------------------------------------------
# Keep an existing target .env; otherwise seed it from the source .env, or fall
# back to the example so the deploy doesn't silently run with no ESP host.
ENV_DEST="$DEST/server/.env"
if [[ -f "$ENV_DEST" ]]; then
  echo "==> keeping existing $ENV_DEST"
elif [[ -f "$SRC/server/.env" ]]; then
  cp "$SRC/server/.env" "$ENV_DEST"
  echo "==> copied .env from source"
else
  cp "$SRC/server/.env.example" "$ENV_DEST"
  echo "!! no .env found — seeded from .env.example; edit $ENV_DEST (HUE_HOST / HUE_TOKEN)"
fi

# --- 4. install runtime deps in the target ----------------------------------
echo "==> installing production deps in target"
( cd "$DEST" && bun install )

# --- 5. (re)start under PM2 --------------------------------------------------
echo "==> starting under PM2"
( cd "$DEST" && pm2 startOrReload ecosystem.config.cjs --update-env )
pm2 save

echo
echo "==> done."
echo "    pm2 logs desktop-hue      # tail"
echo "    pm2 restart desktop-hue   # restart"
echo "    listening on PORT from $ENV_DEST (default 3000)"
echo "    to start on boot: pm2 startup   (run the command it prints, then: pm2 save)"
