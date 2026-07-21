# ConvBox

本地、隐私友好的多功能文件格式转换器——图片 / 音视频 / 文档 / 字幕一站式转换，全部在本机完成，文件不离开你的电脑。

## 支持的转换

- **图片**：格式互转（含 HEIC 读取、ICO 写出、SVG）
- **音视频**：基于 FFmpeg 的容器 / 编码转换，可选 H.264 / H.265 / AV1 / VP9 编码器
- **文档**：基于 Pandoc 的 Markdown ↔ DOCX / PDF / HTML / EPUB，支持链式转换（如 DOC → PDF）
- **Office 互转**：基于 LibreOffice（soffice）的 DOCX / ODT / RTF / PPTX / ODP / XLSX / ODS / CSV 同模块互转及 → PDF（需系统安装 LibreOffice；未安装时该组方向自动隐藏）
- **PDF → HTML**：基于 Poppler（pdftohtml）的有损文本提取
- **字幕**：SRT / VTT / ASS / SSA 互转
- **文件夹批量**：拖入整个目录，统一审阅弹窗确认后批量处理

## 技术栈

- **外壳**：Electron 31 + Vue 3 + Pinia
- **引擎**：sharp（图片）、FFmpeg（音视频）、Pandoc（文档）、LibreOffice/soffice（Office 互转，系统依赖，不打包）、Poppler/pdftohtml（PDF→HTML）。FFmpeg / Pandoc / Poppler 二进制置于 `vendor/`，soffice 在运行时定位系统安装
- **构建 / 打包**：electron-vite + electron-builder（Windows NSIS 安装包）
- **测试**：Vitest 单测 + Playwright E2E

## 目录

```
convbox/
├── src/
│   ├── main/        # Electron 主进程
│   ├── preload/     # 预加载桥
│   ├── renderer/    # Vue 3 渲染层
│   ├── core/        # 转换核心逻辑
│   └── shared/      # 主/渲染共享类型与单一格式来源 formats.ts
├── vendor/          # ffmpeg / pandoc 引擎二进制
├── tests/           # E2E
└── scripts/         # 打包与基准测试
```

## 开发

```bash
npm install
npm run dev          # 开发
npm run build        # 构建产物
npm test             # 单元测试
npm run test:e2e     # 端到端测试
npm run typecheck    # 类型检查
npm run dist:win     # 打包 Windows 安装包
```

## macOS 出包

macOS dmg/zip 由 GitHub Actions（`.github/workflows/build-mac.yml`，`macos-latest` runner）产出，Windows 开发机无法本地构建。当前 mac 包为 ad-hoc 签名（`identity: null`），分发前建议用 Apple Developer ID 签名 + notarize。mac 引擎（ffmpeg/pandoc/poppler）在 workflow 内拉取；注意 `src/core/engine-locator.ts` 目前为 Windows 路径，mac 真正能跑还需按 `process.platform` 适配引擎路径（已知 follow-up）。

## License

[MIT](./LICENSE)
