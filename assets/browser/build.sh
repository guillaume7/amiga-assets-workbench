#!/bin/sh
set -eu
cd "$(dirname "$0")"
cc=${CLANG:-clang}
ld=${WASM_LD:-wasm-ld}
if ! command -v "$ld" >/dev/null && [ -z "${WASM_LD:-}" ] && command -v rustc >/dev/null; then
    host=$(rustc -vV | sed -n 's/^host: //p')
    ld="$(rustc --print sysroot)/lib/rustlib/$host/bin/gcc-ld/wasm-ld"
fi
object=$(mktemp)
trap 'rm -f "$object"' EXIT
"$cc" --target=wasm32 -std=c11 -O2 -Wall -Wextra -Werror -ffreestanding ${BUILD_FLAGS:-} -c "${1:-core}.c" -o "$object"
"$ld" --no-entry --export-memory --strip-all "$object" -o "${WASM_OUT:-${1:-core}.wasm}"
