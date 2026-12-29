#!/usr/bin/env bash
# Run after both cross-target builds and npm run build.
set -euo pipefail
cd "$(dirname "$0")/.."
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
out="$PWD/dist"
for os in windows-x64 macos-arm64; do
  dir="$stage/TinyASR-$os"
  mkdir -p "$dir"/{dist,packaging,vendor/tinyasr,packages/protocol,fixtures}
  cp -R dist/{uxp,cep} "$dir/dist/"
  cp README.md LICENSE CONTRIBUTING.md ROADMAP.md PLAN.md "$dir/"
  cp vendor/tinyasr/{LICENSE,README.md} "$dir/vendor/tinyasr/"
  cp packaging/README.md "$dir/packaging/"
  cp packages/protocol/* "$dir/packages/protocol/"
  cp fixtures/mixed.json "$dir/fixtures/"
  if [[ "$os" = windows-x64 ]]; then
    cp target/x86_64-pc-windows-gnu/release/tinyasr-premiere.exe "$dir/"
  else
    mkdir -p "$dir/TinyASR.app/Contents/MacOS"
    cp packaging/Info.plist "$dir/TinyASR.app/Contents/"
    cp target/aarch64-apple-darwin/release/tinyasr-premiere "$dir/TinyASR.app/Contents/MacOS/"
  fi
  (cd "$stage" && zip -qr "TinyASR-$os-dev.zip" "TinyASR-$os")
  cp "$stage/TinyASR-$os-dev.zip" "$out/"
done
(cd "$out" && shasum -a 256 TinyASR-*-dev.zip > SHA256SUMS)
