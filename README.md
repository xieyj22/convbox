# ConvBox

本地、隐私友好的多功能文件格式转换器——图片 / 音视频 / 文档 / 字幕一站式转换，全部在本机完成，文件不离开你的电脑。

## 支持的转换

- **图片**：格式互转（含 HEIC 读取、ICO 写出、SVG）
- **音视频**：基于 FFmpeg 的容器 / 编码转换
- **文档**：基于 Pandoc 的 Markdown ↔ DOCX / PDF / HTML / EPUB，支持链式转换（如 DOC → PDF）
- **字幕**：SRT / VTT / ASS / SSA 互转
- **文件夹批量**：拖入整个目录，统一审阅弹窗确认后批量处理

## 技术栈

- **外壳**：Electron 31 + Vue 3 + Pinia
- **引擎**：sharp（图片）、FFmpeg（音视频）、Pandoc（文档），引擎二进制置于 `vendor/`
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

## License

[MIT](./LICENSE)
