#!/bin/sh
# Build the Linux edition (AppImage + portable tar.gz). Normal user, no root, no FUSE.
#   sh scripts/linux-build/build-appimage.sh [--version 1.0.22-linux.1]
# Assets (RetroArch, Electron, cores, appimagetool) come from fetch-linux-assets.js and are cached
# under .cache/linux. Output lands in dist/. Nothing is published.
set -e
cd "$(dirname "$0")/../.."
node scripts/linux-build/fetch-linux-assets.js
node scripts/linux-build/build-linux.js "$@"
