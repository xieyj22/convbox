#!/usr/bin/env bash
# 下载 ffmpeg + ffprobe（win32-x64）到 vendor/ffmpeg-win64/
# 源：npmmirror 淘宝二进制镜像（国内 CDN，~5MB/s），镜像了 ffmpeg-static 的 GitHub release 二进制。
# 二进制原本无扩展名，这里存成 .exe 以便 Windows 执行。
set -u
cd "$(dirname "$0")/.."

OUT="vendor/ffmpeg-win64"
BASE="https://registry.npmmirror.com/-/binary/ffmpeg-static/b6.1.1"
mkdir -p "$OUT"

dl() {
  local name="$1" dest="$2"
  echo "下载 $name → $dest ..."
  if ! curl -fL --max-time 300 -A "Mozilla/5.0" -o "$dest" "$BASE/$name"; then
    echo "下载 $name 失败" >&2
    return 1
  fi
}

dl ffmpeg-win32-x64  "$OUT/ffmpeg.exe"   || exit 1
dl ffprobe-win32-x64 "$OUT/ffprobe.exe"  || exit 1

echo "校验："
"$OUT/ffmpeg.exe"  -version | head -1 || { echo "ffmpeg 不可执行" >&2;  exit 1; }
"$OUT/ffprobe.exe" -version | head -1 || { echo "ffprobe 不可执行" >&2; exit 1; }
echo "完成：$OUT/ffmpeg.exe, $OUT/ffprobe.exe"
