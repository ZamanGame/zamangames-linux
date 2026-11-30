#!/usr/bin/env bash
# qa/run-matrix.sh — Helper C. Runs qa/run-matrix.js at every required size.
# Usage (from the repo root): bash qa/run-matrix.sh
# Sizes: 1366x768, 1920x1080, 2560x1440, 3840x2160, 1920x1080@2 (4K at 200%),
#        1536x864@1.25 (125%), 1280x720@1.5 (150%).
# Needs fake game folders at /tmp/fakeg/<system> (any empty .iso/.bin/.zip files).
set -u
cd "$(dirname "$0")/.."

run() { # $1 = SZ, $2 = DSF (optional)
  echo "=== $1 (dsf ${2:-1}) ==="
  if [ -n "${2:-}" ]; then
    SZ="$1" DSF="$2" GH_USERDATA="$(mktemp -d)" GH_TEST_HOOK="$PWD/qa/run-matrix.js" \
      xvfb-run -a -s "-screen 0 4200x2600x24" npx electron --no-sandbox --force-device-scale-factor="$2" .
  else
    SZ="$1" GH_USERDATA="$(mktemp -d)" GH_TEST_HOOK="$PWD/qa/run-matrix.js" \
      xvfb-run -a -s "-screen 0 4200x2600x24" npx electron --no-sandbox .
  fi
}

run 1366x768
run 1920x1080
run 2560x1440
run 3840x2160
run 1920x1080 2
run 1536x864 1.25
run 1280x720 1.5

node qa/make-report.js
echo "done. screenshots/ and qa/results/ are filled, qa/REPORT.md regenerated."
