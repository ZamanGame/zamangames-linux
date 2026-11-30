#!/usr/bin/env bash
# qa/run-matrix-full.sh — Full 4x4 scaling matrix: four window sizes x four scale factors.
# Scale factors simulate Windows display scaling 100/125/150/200% via --force-device-scale-factor,
# same convention as qa/run-matrix.sh (125% = 1536x864@1.25 is replaced by per-size DSF here:
# every window size is rendered at every DSF, so e.g. 1920x1080@2 = 4K at 200%).
# Needs fake game folders at /tmp/fakeg/<system>.
set -u
cd "$(dirname "$0")/.."
SIZES="1366x768 1920x1080 2560x1440 3840x2160"
DSFS="1 1.25 1.5 2"
for sz in $SIZES; do
  for dsf in $DSFS; do
    tag="${sz}@${dsf}"
    echo "=== $tag ==="
    SZ="$sz" DSF="$dsf" GH_USERDATA="$(mktemp -d)" GH_TEST_HOOK="$PWD/qa/run-matrix.js" \
      xvfb-run -a -s "-screen 0 4200x2600x24" npx electron --no-sandbox --force-device-scale-factor="$dsf" .
  done
done
echo "ALL_DONE"
