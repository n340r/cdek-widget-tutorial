#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ -f "${ROOT_DIR}/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${ROOT_DIR}/.env"
  set +a
fi

is_port_free() {
  local port="$1"
  ! lsof -iTCP:"${port}" -sTCP:LISTEN -n -P >/dev/null 2>&1
}

pick_free_port() {
  local start_port="${1:-4010}"
  local port
  for port in $(seq "${start_port}" 4100); do
    if is_port_free "${port}"; then
      echo "${port}"
      return 0
    fi
  done
  return 1
}

PORT="${PORT:-}"
if [[ -z "${PORT}" ]]; then
  PORT="$(pick_free_port 4010)"
fi

echo "Starting PHP service on http://127.0.0.1:${PORT}/service.php"
echo "Env: CDEK_ACCOUNT_IDENTIFIER=${CDEK_ACCOUNT_IDENTIFIER:-<unset>} CDEK_SECRET=${CDEK_SECRET:+<set>}${CDEK_SECRET:-<unset>}"

exec php -S "127.0.0.1:${PORT}" -t "${ROOT_DIR}"

