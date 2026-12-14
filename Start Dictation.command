#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
export PATH="/opt/homebrew/bin:/usr/local/bin:/opt/local/bin:$PATH"
open_browser=1
use_tailscale=0
for flag in "$@"; do
  case "$flag" in
    --help|-h)
      echo 'Usage: bash "Start Dictation.command" [--tailscale] [--no-open]'
      echo 'Use --tailscale with an existing private Tailscale Serve setup. Open its one HTTPS link on both devices.'
      echo 'Dictation waits for OpenResearch to reopen. Close Terminal or press Ctrl+C to stop.'
      exit 0 ;;
    --no-open) open_browser=0 ;;
    --tailscale) use_tailscale=1 ;;
    *) echo "Unknown flag. Use --help." >&2; exit 2 ;;
  esac
done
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
if [[ "$use_tailscale" == 1 ]]; then
  export OR_PREVIEW_TAILSCALE_CONFIG="${OR_PREVIEW_TAILSCALE_CONFIG:-$HOME/Library/Application Support/OpenResearch Dictation/tailscale-owner.json}"
  if [[ ! -r "$OR_PREVIEW_TAILSCALE_CONFIG" ]]; then
    echo 'Set up private Tailscale access first, or omit --tailscale to use this Mac only.' >&2
    exit 1
  fi
  if ! address="$(node -e '
    const {authority}=JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8"));
    if (typeof authority!=="string" || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+\.ts\.net:\d{1,5}$/.test(authority)) process.exit(1);
    console.log("https://"+authority);
  ' "$OR_PREVIEW_TAILSCALE_CONFIG")"; then
    echo 'The saved Tailscale address is invalid.' >&2
    exit 1
  fi
  export OR_PREVIEW_PORT="${OR_PREVIEW_PORT:-4794}"
else
  unset OR_PREVIEW_TAILSCALE_CONFIG
  export OR_PREVIEW_PORT="${OR_PREVIEW_PORT:-4793}"
  address="http://127.0.0.1:$OR_PREVIEW_PORT"
fi
if lsof -tiTCP:"$OR_PREVIEW_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "An add-on or another service is already using port $OR_PREVIEW_PORT. Stop it before starting this one." >&2
  exit 1
fi
node supervise.mjs &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
trap 'exit 0' INT TERM
# Wait for our server, not merely for an occupied port.
for ((i=0;i<30;i++)); do
  if ! kill -0 "$pid" 2>/dev/null; then wait "$pid"; fi
  if /usr/bin/curl --noproxy '*' --fail --silent --max-time 1 -o /dev/null \
      "$address/__handy/button.js"; then
    printf 'OpenResearch Dictation: %s/\n' "$address"
    if [[ "$open_browser" == 1 ]]; then open "$address/"; fi
    wait "$pid"; exit $?
  fi
  sleep 0.15
done
if [[ "$use_tailscale" == 1 ]]; then
  echo 'The private link did not come up. Check that Tailscale is connected and its Serve route still points to the configured add-on port.' >&2
else
  echo "The add-on didn't start. Check the Terminal output." >&2
fi
exit 1
