#!/usr/bin/env sh
set -eu

ROOT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"

echo "[1/2] Building user-web..."
npm --prefix "$ROOT_DIR/user-web" ci --ignore-scripts --no-audit --no-fund
npm --prefix "$ROOT_DIR/user-web" run build

echo "[2/2] Building admin-web..."
npm --prefix "$ROOT_DIR/admin-web" ci --ignore-scripts --no-audit --no-fund
npm --prefix "$ROOT_DIR/admin-web" run build

echo "Done! Static bundles are ready at:"
echo "  - $ROOT_DIR/user-web/dist"
echo "  - $ROOT_DIR/admin-web/dist"
