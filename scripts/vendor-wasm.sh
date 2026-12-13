#!/bin/sh
# Build hedgesync's Rust core for JavaScript into vendor/hedgesync-wasm, from
# a hedgesync checkout ($HEDGESYNC, default ../hedgesync). Needs Rust with
# the wasm32-unknown-unknown target and the wasm-bindgen CLI (see
# hedgesync's crates/hedgesync-wasm/build.sh). The output is committed, so
# building the plugin needs neither.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
hedgesync=$(cd "${HEDGESYNC:-$here/../hedgesync}" && pwd)
out="$here/vendor/hedgesync-wasm"
rm -rf "$out"
"$hedgesync/crates/hedgesync-wasm/build.sh" web "$out"
rm -f "$out/.gitignore"
# wasm-bindgen marks its declarations with blanket tslint/eslint-disable
# comments, which the community plugin review rejects; the files lint
# without them, once the raw exports' externref parameters say unknown
# instead of any (nothing calls those signatures directly).
for f in "$out"/*.d.ts; do
  sed -i '/^\/\* tslint:disable \*\/$/d; /^\/\* eslint-disable \*\/$/d; s/(a: any,/(a: unknown,/' "$f"
done
revision=$(git -C "$hedgesync" rev-parse HEAD)
dirty=$(git -C "$hedgesync" status --porcelain -- crates Cargo.toml Cargo.lock | head -1)
printf '%s%s\n' "$revision" "${dirty:+ (with uncommitted changes)}" > "$out/REVISION"
echo "vendor/hedgesync-wasm from hedgesync $(cat "$out/REVISION")"
