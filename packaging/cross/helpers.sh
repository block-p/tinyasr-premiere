#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
for target in x86_64-pc-windows-gnu aarch64-apple-darwin x86_64-apple-darwin; do
 if [[ "$target" == *apple* ]];then export RUSTC_WRAPPER="$PWD/packaging/cross/mac-wrapper.sh"; else unset RUSTC_WRAPPER;fi
 cargo zigbuild --locked --release -j 4 --target "$target"
done
