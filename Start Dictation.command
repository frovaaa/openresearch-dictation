#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
export PATH="/opt/homebrew/bin:/usr/local/bin:/opt/local/bin:$PATH"
case "${1-}" in
  --help|-h)
    echo 'Usage: bash "Start Dictation.command" [--no-open]'
    echo 'Dictation waits for OpenResearch when it closes and resumes when it reopens. Close Terminal or press Ctrl+C to stop the watcher.'
    exit 0 ;;
  --no-open|'') ;;
  *) echo "Unknown flag. Use --help." >&2; exit 2 ;;
esac
if [[ "$(uname -sm)" != "Darwin arm64" ]]; then
  echo "This package is for Apple Silicon Macs." >&2; exit 1
fi
if ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(+process.versions.node.split(".")[0] < 22 ? 1 : 0)'; then
  echo "Install Node.js 22 or newer from https://nodejs.org/ (or run brew install node), then retry." >&2
  exit 1
fi
if ! /usr/bin/curl --noproxy '*' --fail --silent --max-time 3 -o /dev/null http://127.0.0.1:4792/; then
  echo "Open the OpenResearch Mac app and leave it running, then retry." >&2; exit 1
fi
export OR_FOLLOW_OPENRESEARCH="${OR_FOLLOW_OPENRESEARCH:-1}"
export OR_PREVIEW_PORT="${OR_PREVIEW_PORT:-4793}"
node supervise.mjs &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
trap 'exit 0' INT TERM
# Wait for our server, not merely for an occupied port.
for ((i=0;i<30;i++)); do
  if ! kill -0 "$pid" 2>/dev/null; then wait "$pid"; fi
  if /usr/bin/curl --noproxy '*' --fail --silent --max-time 1 -o /dev/null \
      "http://127.0.0.1:$OR_PREVIEW_PORT/__handy/button.js"; then
    if [[ "${1-}" != "--no-open" ]]; then open "http://127.0.0.1:$OR_PREVIEW_PORT/"; fi
    wait "$pid"; exit $?
  fi
  sleep 0.15
done
echo "The add-on didn't start. Check the Terminal output." >&2
exit 1
