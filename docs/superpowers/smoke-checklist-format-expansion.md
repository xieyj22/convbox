# 格式覆盖大扩展 — 真机冒烟清单

自动化测试覆盖不到的部分（主要是真实文件 + Electron printToPdf 真渲染）。实现完成后逐条手测。

## pandoc 7 新格式 round-trip
- [ ] md ↔ odt（LibreOffice 能打开）
- [ ] md → pptx（PowerPoint/WPS 能打开，标题在）
- [ ] rst → html（标题层级正确）
- [ ] org → docx
- [ ] typst → pdf（链式）+ typst → html
- [ ] ipynb → md（代码块保留）
- [ ] asciidoc → html

## heic 只读源（需真实样张，无编码器无法造测）
- [ ] 真实 iPhone `.heic` 样张 → png / jpg / webp（色彩正确无报错）
- [ ] heic → ico（favicon 可用）

## ico 写出
- [ ] png → ico 在 Windows 资源管理器显示正确图标
- [ ] jpg → ico

## 字幕
- [ ] srt → vtt（WEBVTT 头 + 时间轴）
- [ ] vtt → ass（[Events]）
- [ ] ass → srt（回读正常）
- [ ] srt → sub

## 链式 doc → PDF（真实 Electron printToPdf，非 stub）
- [ ] md → pdf（中文字体正常）
- [ ] docx → pdf
- [ ] rst → pdf

## UI（FormatsPanel 数据驱动 + 下拉）
- [ ] 拖入 `.heic`，目标下拉含 png/jpg/webp/avif/gif/tif/ico
- [ ] 拖入 `.srt`，目标下拉含 vtt/ass/ssa/sub
- [ ] 拖入 `.md`，目标下拉含全部 13 文档 + pdf
- [ ] FormatsPanel 展示墙含五域（图片/视频/音频/文档/字幕）、heic/字幕/新文档都在、副标 v2

## 打包
- [ ] `npm run dist:win` 成功；安装后 heic 解码随 sharp 包可用（asarUnpack 已含 sharp/@img）
