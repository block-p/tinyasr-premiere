#!/usr/bin/env bash
# Local packaging. Adobe's ZXPSignCmd, Wine and ZIP must be on PATH.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
build="$PWD/.local/build"
mkdir -p "$build"
export WINEPREFIX="${WINEPREFIX:-$build/wine}" WINEDEBUG=-all WINEDLLOVERRIDES="mscoree,mshtml="
tool="${ZXPSIGNCMD:-$build/bin/ZXPSignCmd.exe}"
umask 077
private=$(mktemp -d "$build/cep.XXXXXXXX")
trap 'rm -r "$private"' EXIT
# The ephemeral identity signs the extension only. It conveys no publisher trust.
if [[ -z "${CEP_P12:-}" ]]; then
  pass=$(openssl rand -hex 24)
  cert="$private/test.p12"
  openssl req -newkey rsa:2048 -nodes -x509 -days 1095 -subj '/CN=TinyASR local build/O=TinyASR' \
    -addext 'basicConstraints=critical,CA:FALSE' -addext 'keyUsage=critical,digitalSignature' \
    -addext 'extendedKeyUsage=codeSigning' -keyout "$private/key" -out "$private/cert" 2>/dev/null
  openssl pkcs12 -export -legacy -in "$private/cert" -inkey "$private/key" -out "$cert" -passout "pass:$pass"
else
  cert="$CEP_P12"
  pass="${CEP_PASSWORD:?Set CEP_PASSWORD}"
fi
wine "$tool" -sign "$(winepath -w "$PWD/dist/cep")" "$(winepath -w "$private/TinyASR.zxp")" "$(winepath -w "$cert")" "$pass"
wine "$tool" -verify "$(winepath -w "$private/TinyASR.zxp")"
(cd dist/uxp && zip -Xq "$private/TinyASR.ccx" manifest.json index.html host.js editor.html editor.js style.css OFL.txt Vazirmatn-*.ttf)
mv "$private"/TinyASR.{zxp,ccx} dist/
chmod 644 dist/TinyASR.{zxp,ccx}
