#!/bin/sh
# Build the Windows NSIS installer on Linux. Usage:
#   sh scripts/linux-build/setup-wine.sh        # once per sandbox
#   npm ci && npm install --no-save electron-builder@26.18.1
#   sh scripts/linux-build/build.sh [config]    # default: scripts/linux-build/builder.linux.json (Lite)
# Publishing: gh release upload (no GitHub Actions runner needed), same as before.
set -e
CFG=${1:-scripts/linux-build/builder.linux.json}
export PATH=/tmp/syswine/bin:$PATH
npx electron-builder --win nsis -c "$CFG" -p never
