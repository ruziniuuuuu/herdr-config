#!/bin/bash
set -euo pipefail

SOURCE="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
DEST="$(cd -- "$(dirname -- "$0")" && pwd)"

if [[ ! -d "$SOURCE" ]]; then
  printf 'Herdr config not found: %s\n' "$SOURCE" >&2
  exit 1
fi

rsync -a --delete \
  --exclude='.DS_Store' \
  --exclude='.git/' \
  --exclude='node_modules/' \
  --exclude='gpui-kit.d.ts' \
  --exclude='herdr.d.ts' \
  --exclude='jsconfig.json' \
  "$SOURCE/layouts" "$SOURCE/mods" "$SOURCE/themes" "$DEST/"

rsync -a \
  "$SOURCE/keys.json" \
  "$SOURCE/programs.json" \
  "$SOURCE/settings.json" \
  "$DEST/"
