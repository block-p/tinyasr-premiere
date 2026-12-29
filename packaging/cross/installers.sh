#!/usr/bin/env bash
# Assemble local preview installers from the built helpers, panels and FFmpeg.
set -euo pipefail
cd "$(dirname "$0")/../.."
repo=$PWD
build="$repo/.local/build"
stage=$(mktemp -d "$build/pkg.XXXXXXXX")
trap 'rm -r "$stage"' EXIT
umask 022
python3 packaging/cross/notices.py
# Always extract a fresh copy. Files left from earlier builds break CEP signatures.
unzip -q dist/TinyASR.zxp -d "$stage/cep"
makensis -DCEP_SOURCE="$stage/cep" packaging/windows.nsi

root="$stage/root"
flat="$stage/component"
app="$root/Applications/TinyASR.app"
bin="$app/Contents/MacOS"
panel="$root/Applications/TinyASR Panel"
extensions="$root/Library/Application Support/Adobe/CEP/extensions"
mkdir -p "$flat" "$bin" "$panel" "$extensions"
cp -R "$stage/cep" "$extensions/org.tinyasr.cep"
cp -R "$build/notices" "$panel/Notices"
cp dist/TinyASR.ccx packaging/Install.txt "$panel/"
cp packaging/Info.plist "$app/Contents/"
llvm-lipo-19 -create target/{aarch64,x86_64}-apple-darwin/release/tinyasr-premiere -output "$bin/tinyasr-premiere"
llvm-lipo-19 -create "$build"/ff-{arm,intel}/ffmpeg -output "$bin/ffmpeg"
find "$root" -type d -exec chmod 755 {} +
find "$root" -type f -exec chmod 644 {} +
chmod 755 "$bin"/{ffmpeg,tinyasr-premiere}
rcodesign sign --binary-identifier org.tinyasr.ffmpeg "$bin/ffmpeg"
rcodesign sign "$app"
for exe in "$bin"/{ffmpeg,tinyasr-premiere}; do
  llvm-lipo-19 "$exe" -verify_arch x86_64 arm64
  python3 packaging/cross/check_adhoc.py "$exe"
done

mkbom -u 0 -g 80 "$root" "$flat/Bom"
(cd "$root"; find . -print0 | cpio --null -o -H odc --owner=0:80 | gzip -n -9 > "$flat/Payload")
count=$(find "$root" | wc -l)
size=$(du -sk "$root" | cut -f1)
cat > "$flat/PackageInfo" <<XML
<?xml version="1.0" encoding="utf-8"?>
<pkg-info format-version="2" identifier="org.tinyasr.premiere" version="0.1.0" install-location="/" auth="root" relocatable="false" overwrite-permissions="false">
  <payload installKBytes="$size" numberOfFiles="$count"/>
  <bundle-version/><upgrade-bundle/><update-bundle/><atomic-update-bundle/><strict-identifier/><relocate/>
</pkg-info>
XML
pkg="$repo/dist/TinyASR-macOS-Universal.pkg"
(cd "$flat"; xar --compression=none -cf "$pkg" Bom PackageInfo Payload)
mkdir -p "$stage/test/files"
(cd "$stage/test"; xar -xf "$pkg"; cd files; gzip -dc ../Payload | cpio -id --no-absolute-filenames --quiet)
diff -qr "$root" "$stage/test/files"
cd dist
sha256sum TinyASR-Windows-x64-Setup.exe TinyASR-macOS-Universal.pkg TinyASR.ccx TinyASR.zxp > SHA256SUMS
sha256sum -c SHA256SUMS
