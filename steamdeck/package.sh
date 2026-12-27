#!/bin/bash
# Collects the files of a release in the given folder. Run it after the AppImage has been built.
set -euo pipefail
OUT="$(mkdir -p "$1" && cd "$1" && pwd)"
cd "$(dirname "$0")"
cp ../packages/desktop/dist/SleepyGreenlight.AppImage Install-SleepyGreenlight.desktop install.sh "$OUT/"
tar --owner=0 --group=0 --numeric-owner -czf "$OUT/sleepygreenlight-steam.tar.gz" install.sh steam_setup.py art/{icon,portrait,wide,hero,logo}.png
cd "$OUT"
sha256sum SleepyGreenlight.AppImage sleepygreenlight-steam.tar.gz > SHA256SUMS
