#!/bin/sh
# Rebuild extension/sophia/engine/sophia.wasm from core/ (Harper + Sophia's linters).
# Needs: rustup target add wasm32-unknown-unknown. The .wasm is committed so the
# extension still loads unpacked with nothing to build.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT/core"
cargo build -p sophia-wasm --target wasm32-unknown-unknown --release
cp target/wasm32-unknown-unknown/release/sophia_wasm.wasm "$ROOT/extension/sophia/engine/sophia.wasm"
echo "Built extension/sophia/engine/sophia.wasm ($(wc -c < "$ROOT/extension/sophia/engine/sophia.wasm" | tr -d ' ') bytes)"
