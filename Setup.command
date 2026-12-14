#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
export PATH="/opt/homebrew/bin:/usr/local/bin:/opt/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)'; then
  echo 'Install Node.js 22 or newer from https://nodejs.org/ before launching the add-on.'
  exit 1
fi
exec /bin/bash ./setup-handy.sh
