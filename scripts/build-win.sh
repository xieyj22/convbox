#!/usr/bin/env bash
# 打包 ConvBox 为 Windows nsis 安装包。
#
# 两个镜像环境变量必须同时设置（详见 memory: electron-packaging-mirror-workaround）：
#   ELECTRON_MIRROR                    → @electron/get 下载 electron zip 本体（漏设则走 GitHub → ETIMEDOUT）
#   ELECTRON_BUILDER_BINARIES_MIRROR   → electron-builder 下载 nsis / winCodeSign
# 只设其中一个都不够。
#
# EPERM rename 兜底：若 electron-builder 报
#   EPERM: operation not permitted, rename '...win-unpacked.tmp' -> '...win-unpacked'
# 这是 electron-builder 进程在 rename 瞬间持有 .tmp 内文件句柄所致（与镜像无关）。
# 解法：手动 `mv release/win-unpacked.tmp release/win-unpacked` 一次（进程退出后句柄已释放），
# 再跑本脚本——第二次会复用已就位的 win-unpacked，跳过 rename 直出 .exe。
set -euo pipefail
cd "$(dirname "$0")/.."

export ELECTRON_MIRROR="${ELECTRON_MIRROR:-https://npmmirror.com/mirrors/electron/}"
export ELECTRON_BUILDER_BINARIES_MIRROR="${ELECTRON_BUILDER_BINARIES_MIRROR:-https://npmmirror.com/mirrors/electron-builder-binaries/}"

echo "[1/2] electron-vite build..."
npm run build

echo "[2/2] electron-builder --win nsis  (mirrors: $ELECTRON_MIRROR)"
npx electron-builder --win nsis

echo "完成。产物在 release/"
