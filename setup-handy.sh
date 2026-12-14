#!/bin/bash
# Installs only the signed, pinned Handy runtime for this user and one model.
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
if [[ "$(uname -sm)" != "Darwin arm64" ]]; then
  echo "This preview setup supports Apple Silicon Macs." >&2
  exit 1
fi
vendor="$PWD/vendor"
app="$vendor/Handy.app"
bin="$app/Contents/MacOS/Handy"
models="$HOME/Library/Application Support/com.pais.handy/models"
filename=parakeet-tdt-0.6b-v3-Q8_0.gguf
digest=5859f77944efcd8eafa23a6350731960b2b55b2203df51f319665c807d802cc7
archive_digest=2787fa6a4bfd645c20307c3cbe1dce17d4bb906f8400ecc430c4d5cc8e48f097
mkdir -p "$vendor" "$models"
work="$(mktemp -d "$vendor/.handy-setup.XXXXXXXX")"
partial=""
trap 'rm -rf -- "$work"; if [[ -n "$partial" ]]; then rm -f -- "$partial"; fi' EXIT
digest_ok(){ [[ -f "$2" ]] && printf '%s  %s\n' "$1" "$2" | shasum -a 256 -c - >/dev/null; }
if [[ ! -x "$bin" ]]; then
  if [[ -e "$app" ]]; then echo "There is an incomplete Handy.app in vendor; move it aside and retry." >&2; exit 1; fi
  echo "Downloading the official Handy 0.10.3 release…"
  /usr/bin/curl --fail --location --proto '=https' --proto-redir '=https' --max-time 180 \
    https://github.com/cjpais/Handy/releases/download/v0.10.3/Handy_aarch64.app.tar.gz -o "$work/Handy.tgz"
  digest_ok "$archive_digest" "$work/Handy.tgz" || { echo "Handy download did not match its checksum."; exit 1; }
  tar -xzf "$work/Handy.tgz" -C "$work"
  codesign --verify --deep --strict "$work/Handy.app"
  mv "$work/Handy.app" "$app"
fi
if ! digest_ok "$digest" "$models/$filename"; then
  if [[ -e "$models/$filename" ]]; then echo "An existing model failed the checksum. Move it aside and retry." >&2; exit 1; fi
  echo "Downloading the multilingual Parakeet model (about 705 MB)…"
  partial="$(mktemp "$models/.openresearch-parakeet.XXXXXXXX")"
  /usr/bin/curl --fail --location --proto '=https' --proto-redir '=https' --max-time 600 \
    "https://huggingface.co/handy-computer/parakeet-tdt-0.6b-v3-gguf/resolve/85ac09ea12fc4b1112fa76810059364bc6adc9de/$filename" -o "$partial"
  digest_ok "$digest" "$partial" || { echo "Model download did not match its checksum."; exit 1; }
  mv "$partial" "$models/$filename"
  partial=""
fi
if [[ ! -x /opt/local/bin/ffmpeg && ! -x /opt/homebrew/bin/ffmpeg && ! -x /usr/local/bin/ffmpeg ]]; then
  if [[ -x /opt/homebrew/bin/brew ]]; then
    echo "Installing ffmpeg with Homebrew to read iPhone audio…"
    /opt/homebrew/bin/brew install ffmpeg
  else
    echo "Install ffmpeg with Homebrew (brew install ffmpeg) or MacPorts, then recheck." >&2
    exit 1
  fi
fi
echo "Handy is ready. In OpenResearch, tap Check again."
