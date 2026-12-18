#!/usr/bin/env bash
set -euo pipefail

# Sync one card set's assets (the set JSON and .webp textures, shadowbox layers included) to the server.
# Only that set's folder is touched, and nothing is deleted there: other sets and older files stay.

REMOTE_HOST="${1:?Usage: sync-assets.sh <user@host> <setId> [public-dir]}"
SET_ID="${2:?Usage: sync-assets.sh <user@host> <setId> [public-dir]}"
SOURCE="${3:-./public}"
DEST="/mnt/HC_Volume_102273859/pokebox-assets/${SET_ID}/"

if [[ ! -d "${SOURCE}/${SET_ID}" ]]; then
  echo "No set folder at ${SOURCE}/${SET_ID}"
  exit 1
fi

echo "Syncing ${SOURCE}/${SET_ID}/ to ${REMOTE_HOST}:${DEST} ..."
rsync -avz \
  --include='*/' \
  --include='*.webp' \
  --include='*.json' \
  --exclude='*' \
  "${SOURCE}/${SET_ID}/" "${REMOTE_HOST}:${DEST}"
echo "Done."
