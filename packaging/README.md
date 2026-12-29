# Developer builds and release checks

## Local preview installers

See [Install.txt](Install.txt) for the user workflow. The Windows setup installs the helper per user. The universal macOS package installs the app under Applications and CEP under Library. Both include FFmpeg, notices, the CEP extension and the CCX file. Creative Cloud Desktop handles CCX installation separately.

The Linux cross-build creates unsigned installers. The macOS executables use ad hoc signatures, and the CEP extension uses an ephemeral development certificate unless one is supplied. These identities provide no publisher trust. The Windows installation, mixed-script alpha export and removal have been exercised in Wine. The Mac package has been unpacked and checked for payload integrity, both CPU slices and executable code hashes. Neither workflow has been validated in native Premiere.

### Build on Linux

Use Node 24, current stable Rust with all three targets below, cargo-zigbuild 0.25.1, Zig 0.16, LLVM 19, Python 3, make, Wine, OpenSSL, zip, unzip, NSIS 3, cpio, gzip, xar, mkbom (bomutils), and rcodesign 0.29.0. Provide a MinGW dlltool or a link from x86_64-w64-mingw32-dlltool to llvm-dlltool-19. Supply Adobe ZXPSignCmd for Windows in `.local/build/bin/ZXPSignCmd.exe` or set ZXPSIGNCMD to its absolute path. Use a clean workspace and keep signing credentials outside the checkout.

```sh
npm ci
npm test
rustup target add x86_64-pc-windows-gnu aarch64-apple-darwin x86_64-apple-darwin
bash packaging/cross/helpers.sh
mkdir -p .local/build
(
  cd .local/build
  curl -fLO https://ffmpeg.org/releases/ffmpeg-8.1.4.tar.xz
  echo '8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac  ffmpeg-8.1.4.tar.xz' | sha256sum -c - && tar xf ffmpeg-8.1.4.tar.xz
)
for cpu in win arm intel; do bash packaging/cross/encoder.sh "$cpu" || exit 1; done
xvfb-run -a bash packaging/panels.sh
bash packaging/cross/installers.sh
(cd dist && sha256sum -c SHA256SUMS)
```

The cross linker uses a small CoreFoundation declaration file for sys-locale. macOS provides the implementation. For native releases use the Apple SDK, verify the signatures in macOS and complete the host checks below. The older developer archive script creates unpacked development builds without the encoder.

## Development installation

From a native checkout, run `npm ci`, `npm run build` and `cargo build --release --locked`. A developer archive already has the panel folders and a prebuilt helper.

- **Windows x64** — put `tinyasr-premiere.exe` and a compatible static `ffmpeg.exe` together under `%USERPROFILE%\TinyASR\bin`. For CEP, copy the **contents** of dist/cep to `%APPDATA%\Adobe\CEP\extensions\org.tinyasr.cep`.
- **macOS** — place the helper and a static ffmpeg in `/Applications/TinyASR.app/Contents/MacOS`. The app wrapper in the development archive includes Info.plist. For CEP, copy dist/cep to `~/Library/Application Support/Adobe/CEP/extensions/org.tinyasr.cep`. Use a locally built and appropriately signed bundle for host tests. The helper must have access to the project media. The FFmpeg binary must match the target CPU.
- **Premiere 25.0–25.5** — use Adobe's CEP development environment to load the unsigned panel from the directory above. Restart Premiere and open the extension from the Window menu. A production install requires a signed CEP payload. Keep signatures intact when staging.
- **Premiere 25.6+** — use UXP Developer Tool to add `dist/uxp/manifest.json`, load it with Premiere running, then open the panel from Plugins. Only load the matching panel. The helper is launched through [Adobe shell consent](https://developer.adobe.com/premiere/uxp/resources/recipes/external-process/). The [local WebView](https://developer.adobe.com/premiere/uxp/uxp-api/reference-js/global-members/html-elements/html-web-view-element) uses the local-only message bridge. To prepare a public build, register a plugin ID, update the manifest and use Adobe's packaging tool to produce a matching CCX.

## Native installer staging for signed builds

Start from a clean build on each OS. Stage a reviewed FFmpeg binary under dist/encoder/ffmpeg or ffmpeg.exe. Include dist/encoder/NOTICE.txt with source, exact encoder build configuration and license information plus applicable third-party notices. Verify with `ffmpeg -h encoder=prores_ks`. Production staging also requires a signed CEP panel in dist/cep and an Adobe-packaged dist/TinyASR.ccx. The scripts accept unpacked developer panels for testing. Never commit signing artifacts.

### Windows

Use Inno Setup 6. Run `ISCC packaging\windows.iss` for a test installer. For release, sign and timestamp the helper first. Configure the Inno sign tool named tinyasr, pass /DSignRelease and check both installer and uninstaller signatures. Review the CCX installation prompt. Use Apps & Features for the helper and CEP panel and Creative Cloud for UXP removal. Preserve the user data directories.

### macOS

Run `bash packaging/macos.sh` on the matching Mac with the Xcode command line tools. Set APP_IDENTITY and INSTALLER_IDENTITY to Developer ID Application and Installer keychain identities for signing. Set NOTARY_PROFILE to an existing notarytool keychain profile for submission and stapling. Install the resulting PKG, then open the CCX under /Applications/TinyASR Panel through Creative Cloud. Verify the resulting bundle and notarization independently. Remove the installed app and panel directories manually and use Creative Cloud for UXP removal.

## Checks before distributing binaries

| Environment | 25.0 | 25.5 | 25.6 | Latest |
|---|---|---|---|---|
| Windows x64 | Pending | Pending | Pending | Pending |
| macOS Apple silicon | Pending | Pending | Pending | Pending |
| macOS Intel where supported | Pending | Pending | Pending | Pending |

Record the Premiere patch version, OS, CPU, installation method, consent and denial behavior. Verify fresh installation without developer mode, upgrade, rollback, uninstall, saved projects and retained linked renders. Smoke check all available intermediate 25.x builds.

Use a disposable project. Test a short Persian and English edit at 10 s and 40 s, muted and overlapping tracks, range, nested media via mixdown, speed changes, sequence switches, nonzero display timecode, empty or occupied destinations, mixed-script corrections, offline restart, failed downloads, cancellation and undo. Compare the preview and exported alpha over white and black backgrounds. Test opted-in automatic updates only on an isolated track. Confirm unrelated clips, project items and timeline settings remain untouched.

Include short and hour-long sequences at 24, 25, 24000/1001 and 30000/1001 fps in horizontal, portrait and square layouts. Record drift, word accuracy, highlight timing, latency, CPU, peak RAM and storage. Hold release on data loss, privacy failures, unexpected overwrites or unexplained drift. Review licenses, ship notices and publish checksums, verified support matrix, release tag and corresponding source only after approval.
