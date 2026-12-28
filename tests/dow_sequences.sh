#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
library=${1:-.local/library}
py=${PYTHON:-python3}
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
cp assets/browser/*.h assets/browser/shooter.c assets/browser/build.sh "$temp/"
"$py" scripts/dow_tables.py "$library/dogs-of-war/dow-stage.bin" > "$temp/dow_tables.h"
WASM_OUT="$temp/shooter.wasm"
export WASM_OUT
BUILD_FLAGS=-DDOW_COMPARE sh "$temp/build.sh" shooter
"$py" scripts/dow_sequences.py "$library"
