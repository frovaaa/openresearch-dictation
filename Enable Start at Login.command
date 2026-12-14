#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:/opt/local/bin:$PATH"
node_bin="$(command -v node || true)"
[[ -n "$node_bin" ]] || { echo 'Install Node.js 22 or later first.'; exit 1; }
"$node_bin" -e 'if (+process.versions.node.split(".")[0]<22) process.exit(1)'
label=local.openresearch.dictation
domain="gui/$(id -u)"
plist="$HOME/Library/LaunchAgents/$label.plist"
if [[ -e "$plist" ]] || lsof -nP -iTCP:4793 -sTCP:LISTEN >/dev/null 2>&1; then
  echo 'Stop the manual launcher first, or disable the existing login item before changing folders.'
  exit 1
fi
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs/OpenResearch Dictation"
umask 077
"$node_bin" - "$plist" "$label" "$node_bin" "$PWD/supervise.mjs" "$HOME/Library/Logs/OpenResearch Dictation" <<'JS'
const fs=require('node:fs');
const [out,label,node,entry,logs]=process.argv.slice(2);
const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
fs.writeFileSync(out,'<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>'+
 '<key>Label</key><string>'+label+'</string><key>ProgramArguments</key><array><string>'+xml(node)+'</string><string>'+xml(entry)+'</string></array>'+
 '<key>RunAtLoad</key><true/><key>EnvironmentVariables</key><dict><key>OR_FOLLOW_OPENRESEARCH</key><string>1</string></dict><key>StandardOutPath</key><string>'+xml(logs+'/startup.log')+'</string>'+
 '<key>StandardErrorPath</key><string>'+xml(logs+'/startup-error.log')+'</string></dict></plist>\n',{flag:'wx',mode:0o600});
JS
if ! launchctl bootstrap "$domain" "$plist"; then
  rm -f "$plist"
  echo 'macOS did not enable the login item. Start Dictation.command still works.'
  exit 1
fi
echo 'Dictation will now start when OpenResearch is available after login. It will not open a browser or start recording.'
