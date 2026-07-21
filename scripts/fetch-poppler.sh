#!/usr/bin/env bash
# 下载 poppler-windows(pdftohtml.exe + 依赖 dll)到 vendor/poppler-win64/
# 走 gh-proxy 镜像避开 GitHub 直连(沿用 ffmpeg 镜像坑经验)
set -e
MIRROR="${MIRROR:-https://gh-proxy.com/https://github.com/oschwartz10612/poppler-windows/releases/download}"
VER="${POPPLER_VER:-24.08.0-0}"
URL="$MIRROR/v$VER/Release-$VER.zip"
TMP="$(mktemp -d)"
mkdir -p vendor/poppler-win64
echo "==> $URL"
curl -L --fail -o "$TMP/poppler.zip" "$URL"
unzip -o "$TMP/poppler.zip" -d "$TMP/ex" >/dev/null
# release 解压为 poppler-<ver>/Library/bin/*.exe+dll;整目录拷贝(运行时依赖同目录 dll)
BIN_DIR="$(find "$TMP/ex" -type d -name bin | head -1)"
echo "bin dir: $BIN_DIR"
cp "$BIN_DIR"/* vendor/poppler-win64/
rm -rf "$TMP"
test -f vendor/poppler-win64/pdftohtml.exe && echo "OK: vendor/poppler-win64/pdftohtml.exe" || { echo "FAIL: 未找到 pdftohtml.exe,检查 release 布局/版本"; exit 1; }
