#!/bin/bash
# Usage: scripts/package-release.sh path-to-or-dictation-worker
set -euo pipefail
worker="${1:?Pass the built ARM64 or-dictation-worker}"
[[ "$worker" = /* ]] || worker="$PWD/$worker"
test -x "$worker"
[[ "$(/usr/bin/lipo -archs "$worker")" = arm64 ]]
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
folder='OpenResearch Dictation'
artifact="OpenResearch-Dictation-macOS-arm64.zip"
mkdir -p "dist" "$work/$folder/vendor"
# Git archive includes only tracked source at the committed release revision.
git archive HEAD | tar -xf - -C "$work/$folder"
cp "$worker" "$work/$folder/vendor/or-dictation-worker"
chmod 755 "$work/$folder/vendor/or-dictation-worker"
(cd "$work" && COPYFILE_DISABLE=1 /usr/bin/zip -qrX "$artifact" "$folder")
mv "$work/$artifact" "dist/$artifact"
(cd dist && shasum -a 256 "$artifact" > "$artifact.sha256")
printf 'Created dist/%s and checksum\n' "$artifact"
