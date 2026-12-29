#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
app="$stage/Applications/TinyASR.app"
bin="$app/Contents/MacOS"
res="$app/Contents/Resources"
cep="$stage/Library/Application Support/Adobe/CEP/extensions/org.tinyasr.cep"
mkdir -p "$bin" "$res" "$cep"
cp target/release/tinyasr-premiere dist/encoder/ffmpeg "$bin/"
cp dist/encoder/NOTICE* README.md LICENSE "$res/"
cp vendor/tinyasr/LICENSE "$res/TinyASR-LICENSE.txt"
cp -R dist/uxp "$res/"
cp -R dist/cep/. "$cep/"
if [[ -f dist/TinyASR.ccx ]]; then
  mkdir -p "$stage/Applications/TinyASR Panel"
  cp dist/TinyASR.ccx "$stage/Applications/TinyASR Panel/"
fi
chmod +x "$bin/"*
cp packaging/Info.plist "$app/Contents/Info.plist"
sign=()
if [[ -n "${APP_IDENTITY:-}" ]]; then
  codesign --force --options runtime --timestamp --sign "$APP_IDENTITY" "$bin/ffmpeg"
  codesign --force --options runtime --timestamp --sign "$APP_IDENTITY" "$app"
  codesign --verify --deep --strict "$app"
  sign=(--sign "${INSTALLER_IDENTITY:?Missing Installer identity}")
fi
out="dist/TinyASR-macOS-$(uname -m).pkg"
pkgbuild --root "$stage" --identifier org.tinyasr.premiere --version 0.1.0 --install-location / "${sign[@]}" "$out"
if [[ -n "${NOTARY_PROFILE:-}" ]]; then
  xcrun notarytool submit "$out" --keychain-profile "$NOTARY_PROFILE" --wait
  xcrun stapler staple "$out"
  xcrun stapler validate "$out"
fi
shasum -a 256 "$out" > "$out.sha256"
