#!/bin/sh
# Usage: sh tests/ik_regression.sh /path/to/collection
set -eu
cd "$(dirname "$0")/.."
export COLLECTION="$1"
node tests/ik_engine.mjs "$1"
for name in ik-combat-check ik-joystick-final ik-holdout; do
    node scripts/ik_compare.mjs "$1/$name/report.json" --strict
done
for name in ik-ai-check ik-ai-stick ik-holdout; do
    node scripts/ik_rng_check.mjs "$1/$name/report.json"
done

if [ -f "$1/ik-scenery/report.json" ]; then
    node scripts/ik_av_check.mjs "$1"
fi
if [ -f "$1/ik-balls/report.json" ] && [ -f "$1/ik-bombs/report.json" ]; then
    node scripts/ik_bonus_check.mjs "$1"
fi
