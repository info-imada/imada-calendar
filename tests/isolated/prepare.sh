#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source tests/isolated/environment.sh
name=imada-qa-disposable
test "$(docker inspect -f '{{index .Config.Labels "purpose"}}' "$name")" = calendar-synthetic-qa
test "$(docker port "$name" 3306/tcp)" = 127.0.0.1:33317
docker exec "$name" healthcheck.sh --connect --innodb_initialized
pnpm exec prisma migrate deploy
docker exec -i "$name" mariadb -ufixture -pfixture imada_qa_disposable < tests/isolated/laravel-contract.sql
