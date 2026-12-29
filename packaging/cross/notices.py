"""Collect corresponding FFmpeg source, configuration and bundled license texts."""
from pathlib import Path
import hashlib
import json
import shutil
import subprocess

build = Path(".local/build")
out = build / "notices"
out.mkdir(exist_ok=True)
src = build / "ffmpeg-8.1.4.tar.xz"
assert hashlib.sha256(src.read_bytes()).hexdigest() == "8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac"
for filename, target in [
    ("LICENSE", "GPL-3.txt"),
    ("vendor/tinyasr/LICENSE", "TinyASR-Apache-2.0.txt"),
    ("packaging/notices/silero.txt", "Silero-VAD-MIT.txt"),
    ("node_modules/json3/LICENSE", "JSON3-MIT.txt"),
    ("assets/fonts/OFL.txt", "Vazirmatn-OFL.txt"),
    ("packaging/cross/encoder.sh", "build-ffmpeg.sh"),
    (build / "ffmpeg-8.1.4/COPYING.LGPLv2.1", "FFmpeg-LGPL-2.1.txt"),
    (src, src.name),
]:
    shutil.copyfile(filename, out / target)
targets = ["x86_64-pc-windows-gnu", "aarch64-apple-darwin", "x86_64-apple-darwin"]
args = ["cargo", "metadata", "--locked", "--format-version", "1"]
for platform in targets:
    args.extend(["--filter-platform", platform])
packages = json.loads(subprocess.check_output(args))["packages"]
with (out / "Third-party.txt").open("w", encoding="utf-8") as file:
    print("""TinyASR for Premiere 0.1.0, GPL-3.0-or-later
Source and instructions at https://github.com/block-p/tinyasr-premiere
Upstream engine and models by dkaraush and contributors
https://github.com/dkaraush/tinyasr/tree/ded454fb883c967cbb970a866170ada4b7f85fc9
Vazirmatn 33.003 by the Vazirmatn Project Authors
https://github.com/rastikerdar/vazirmatn/tree/v33.003
This program invokes an independent local FFmpeg process.
FFmpeg 8.1.4 by the FFmpeg developers, LGPL-2.1-or-later.
https://ffmpeg.org/releases/ffmpeg-8.1.4.tar.xz
The unmodified source archive and build script accompany this notice.
Extract the archive into BUILD_ROOT, then run bash build-ffmpeg.sh
with win, arm or intel and Zig 0.16 on PATH.
""", file=file)
    for pkg in sorted(packages, key=lambda x:x["name"]):
        if not pkg["source"]:
            continue
        root = Path(pkg["manifest_path"]).parent
        print("\n", pkg["name"], pkg["version"], pkg["license"], pkg.get("repository") or "", file=file)
        files = [p for p in root.iterdir() if p.is_file() and p.name.lower().startswith(("license","licence","copying","notice"))]
        if pkg["name"]=="harfrust" and not files:
            files.append(Path("packaging/notices/harfrust.txt"))
        if pkg["name"]=="aws-lc-sys":
            files.extend((root/"aws-lc").glob("LICENSE*"))
        if not files:
            raise RuntimeError("Review missing license for "+pkg["name"])
        for f in sorted(files):
            if f.is_file():
                print(f.read_text(errors="replace"), file=file)
