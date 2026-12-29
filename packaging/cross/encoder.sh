#!/usr/bin/env bash
# Build a small offline FFmpeg for the helpers, with no external codec libraries.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
work="${BUILD_ROOT:-$root/.local/build}"
version=8.1.4
arch=$1
case "$arch" in
  win) cpu=x86_64; os=mingw32; target=x86_64-windows-gnu ;;
  arm) cpu=aarch64; os=darwin; target=aarch64-macos.13.0 ;;
  intel) cpu=x86_64; os=darwin; target=x86_64-macos.13.0 ;;
  *) echo "usage: encoder.sh win|arm|intel"; exit 1 ;;
esac
ldflags=""
if [[ "$os" == darwin ]]; then ldflags="-Wl,-headerpad,0x1000"; fi
mkdir -p "$work/ff-$arch"
cd "$work"
echo "8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac  ffmpeg-$version.tar.xz" | sha256sum -c -
cd "ff-$arch"
cat > cc <<WRAP
#!/usr/bin/env bash
args=()
for arg; do
  case "\$arg" in
    -Wl,-dynamic,-search_paths_first|-Wl,-no_warn_duplicate_libraries|-Wl,--pic-executable,-e,mainCRTStartup) ;;
    *) args+=("\$arg") ;;
  esac
done
exec zig cc -target $target -fno-sanitize=all "\${args[@]}"
WRAP
chmod +x cc
../ffmpeg-$version/configure --enable-cross-compile --target-os="$os" --arch="$cpu" \
 --extra-ldflags="$ldflags" --cc=./cc --ar="zig ar" --ranlib="zig ranlib" --nm=llvm-nm-19 --strip=llvm-strip-19 \
 --disable-autodetect --disable-network --disable-debug --disable-doc --disable-asm --disable-stripping \
 --disable-programs --disable-everything --enable-ffmpeg --disable-avdevice \
 --enable-protocol=file,pipe --enable-muxer=mov,pcm_f32le \
 --enable-demuxer=wav,rawvideo,mov,mp3,aac,flac,ogg,matroska,avi,asf,mpegps,mpegts,aiff,caf,mxf,w64,ac3,eac3 \
 --enable-decoder=rawvideo,pcm_*,aac,aac_latm,mp3,mp3float,mp2,flac,vorbis,opus,alac,ac3,eac3,wmav1,wmav2 \
 --enable-encoder=pcm_f32le,prores_ks --enable-parser=aac,aac_latm,flac,mpegaudio,opus,ac3,vorbis \
 --enable-filter=scale,format,aresample,atempo,adelay,amix,anull,null,atrim,trim,aformat,abuffer,abuffersink,buffer,buffersink
make -j "${JOBS:-3}"
