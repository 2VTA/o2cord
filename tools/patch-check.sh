#!/usr/bin/env bash
# o2cord patch check: builds the "reporter" version, runs it in a second, logged-out Discord (own temp profile, your own
# Discord keeps running) and lists every plugin patch / module search that no longer fits the Discord build.
# Usage (Git Bash): tools/patch-check.sh [canary|stable] [file.json to save module sources]
#   "stable" = the web files normal Discord loads, still run in the Canary program   -> result in %TEMP%\o2cord-patch-check.txt
set -u
cd "$(dirname "$0")/../o2cord-source" || exit 1
T="${TEMP//\\//}/o2cord-patch-check"; mkdir -p "$T/data" "$T/profile" "$T/build"
D="${LOCALAPPDATA//\\//}/o2cord/dist"; CH=${1:-canary}; N=DiscordCanary
[ "$CH" = stable ] && export DISCORD_WEBAPP_ENDPOINT=https://discord.com DISCORD_TEST=1
EXE=$(ls -d "${LOCALAPPDATA//\\//}/$N"/app-*/"$N.exe" | sort -V | tail -1)
rm -rf "$T/keep"; cp -r dist "$T/keep"
VENCORD_HASH=reporter VENCORD_REMOTE=2VTA/o2cord node --require=./scripts/suppressExperimentalWarnings.js scripts/build/build.mjs --disable-updater --reporter > "$T/build.log" 2>&1 || { tail "$T/build.log"; exit 1; }
cp dist/renderer.js "$T/build/"; cp "$T"/keep/*.* dist/
cp "$D/renderer.js" "$T/renderer.live.js"; cp "$T/build/renderer.js" "$D/renderer.js"
trap 'cp "$T/renderer.live.js" "$D/renderer.js"' EXIT
VENCORD_USER_DATA_DIR="$(cygpath -w "$T/data")" "$EXE" --multi-instance --remote-debugging-port=9231 --user-data-dir="$(cygpath -w "$T/profile")" > "$T/discord.log" 2>&1 &
node ../tools/patch-check-cdp.mjs "$T/../o2cord-patch-check.txt" ${2:-}
powershell -c "Get-CimInstance Win32_Process -Filter \"Name='$N.exe'\" | where {\$_.CommandLine -match 'o2cord-patch-check'} | %{ Stop-Process -Id \$_.ProcessId -Force -EA SilentlyContinue }"
