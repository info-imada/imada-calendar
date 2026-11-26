#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cp tests/isolated/laravel-bcrypt.php "$tmp/"
cat > "$tmp/composer.json" <<'JSON'
{"require":{"illuminate/hashing":"12.19.3"},"config":{"allow-plugins":false}}
JSON
docker run --rm -v "$tmp:/fixture" -w /fixture composer:2 composer install --no-interaction --no-scripts --no-plugins >&2
export IMADA_LARAVEL_FIXTURE_PATH="$tmp"
pnpm exec vitest run src/lib/legacy-control-horario/laravel-bcrypt.integration.test.ts
