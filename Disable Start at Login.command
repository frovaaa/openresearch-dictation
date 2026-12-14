#!/bin/bash
set -euo pipefail
label=local.openresearch.dictation
plist="$HOME/Library/LaunchAgents/$label.plist"
if [[ ! -f "$plist" ]]; then echo 'This package has no login item.'; exit 0; fi
if [[ "$(/usr/libexec/PlistBuddy -c 'Print :Label' "$plist")" != "$label" ]]; then
  echo 'Unrecognized login item; nothing changed.'; exit 1
fi
if launchctl print "gui/$(id -u)/$label" >/dev/null 2>&1; then
  launchctl bootout "gui/$(id -u)/$label"
fi
rm -f "$plist"
echo 'Automatic startup is off. Use Start Dictation.command to run it manually.'
