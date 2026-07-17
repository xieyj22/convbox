# ConvBox 格式覆盖大扩展（v2） — 设计文档

- **日期**：2026-07-17
- **状态**：已确认，待写实现计划
- **项目目录**：`E:\claude\convbox\`

## 1. 问题与目标

ConvBox v1 已覆盖：图像（jpg/png/webp/avif/gif/tif rw，bmp/svg 只读源）、视频（mp4/mkv/mov/avi/ts/webm）、音频（mp3/wav/m4a/flac/ogg/opus/aac）、文档（md/html/docx/epub/rtf/txt/latex，pandoc）、html→pdf（Electron printToPDF）。

但现成的两个引擎（pandoc、ffmpeg）远没用满，还有大片格式「能转却没注册」；同时最常被问的「md/docx 转 PDF」「iPhone 的 heic 照片怎么转 jpg」都缺。

**目标**：用最小架构改动，把格式互转矩阵大幅铺开，覆盖用户高频需求。新增分四块，按成本递增：

| 块 | 内容 | 依赖 | 成本 |
|---|---|---|---|
| ① 文档大扩展 | pandoc 再喂 7 个格式 | 现成 pandoc | 近免费 |
| ② 字幕互转 | srt/vtt/ass/ssa/sub 互转 | 现成 ffmpeg | 近免费 |
| ③ 链式 doc→PDF | 任意文档途经 html 转 PDF | 复用 html→pdf | 低（新概念） |
| ④ heic 只读源 + ico 写出 | iPhone 照片转出 / favicon 生成 | sharp 解码 + 纯 JS ICO | 中（不引新引擎） |

**非目标（本轮不做）**：
- memory 记录的 4 个自检待修项（取消不杀进程 / 同名输出 TOCTOU / 并发数显示不符 / 进度刷屏）——单独一轮，避免与格式扩展混在一起难 review。
- ico 读取、heic 写出（需 x265/ImageMagick）、视频抽字幕轨、ImageMagick 全家桶、电子书 mobi/azw3（需 Calibre）。

## 2. 新增格式清单

### ① 文档（扩 `doc-converter.ts` 的 `DOCS` 列表）
现 `DOCS = md, html, docx, epub, rtf, txt, latex`，新增 7 个（pandoc 原生 rw，无需 LaTeX 引擎）：

| 格式 | 说明 | pandoc format id |
|---|---|---|
| odt | OpenDocument Text（LibreOffice/Word） | `odt` |
| pptx | PowerPoint | `pptx` |
| rst | reStructuredText（Python 文档） | `rst` |
| org | Emacs Org | `org` |
| typst | Typst（与 MDFlow 同引擎，可联动） | `typst` |
| ipynb | Jupyter Notebook | `ipynb` |
| asciidoc | AsciiDoc | `asciidoc`（或 `asciidoctor`） |

→ 文档互转矩阵从 7×7 扩到 14×14。`buildDirections` 不变（仍 `for s for t if s!==t`）。

### ② 字幕（新 `SubtitleConverter`）
集合 `SUB = { srt, vtt, ass, ssa, sub }`，两两互转（`s!==t`）。`ffmpeg -i in.srt out.vtt` 原生支持；个别方向需显式 `-c:s <codec>` 兜底（见 §5）。

### ③ 链式 doc→PDF（新 `ChainedConverter`）
对 §2① 的全部 14 个文档格式，新增 `*→pdf` 方向（`html→pdf` 已直连，不重复注册）。途经 `html`：
- `md/docx/epub/rtf/txt/latex/odt/pptx/rst/org/typst/ipynb/asciidoc → html`（pandoc）→ `html→pdf`（printToPDF）。

### ④ 图像
- `heic` 加入 `image-converter.ts` 的 `READABLE`（sharp 预编译版自带 libheif 1.18.2 解码）→ 可转 png/jpg/webp/avif/gif/tif。**只读源**（写 heic 需 x265，预编译版无，本轮不做）。
- `ico` 新 `IcoConverter`：纯 JS ICO 封装器，PNG-based（Vista+ 通用）。**仅写出目标**，无读取。

## 3. 架构改动

全部收敛在 `src/core/` 与注册装配，不动 `TaskQueue`/`Task` 类型、不动 IPC 契约、不动进度语义。

```
src/core/
  types.ts                  —— ConversionParams 可选加 SubtitleParams（v1 可先留空接口位）
  converter-registry.ts     —— +lookupPath(src, tgt) 两次 lookup 辅助（ChainedConverter 用）
  converters/
    doc-converter.ts        —— DOCS +7；convert 改为带 -f/-t 显式格式 id（见 §5）
    subtitle-converter.ts   —— 新：spawn ffmpeg，SUB 互转
    chained-converter.ts    —— 新：构造注入 registry，convert 懒查 src→html→pdf
    ico-converter.ts        —— 新：纯 JS ICO 封装（ICONDIR+ICONDIRENTRY+PNG payload）
    image-converter.ts      —— READABLE +heic（bmp 源已走 ffmpeg 中转，模式同）
  index.ts                  —— createRegistry 装配新 converter；ChainedConverter 在 HtmlPdf 注册后注入 registry 引用
```

### 3.1 ChainedConverter 契约（核心新概念）

- **directions**：`DOCS.filter(s => s!=='html').flatMap(s => [[s,'pdf']])` —— 即 13 条 `doc→pdf`。
- **构造**：`new ChainedConverter(registry)`，持有 registry 引用。**懒查找**规避注册顺序耦合——convert 时才查 `registry.lookup(src,'html')` 与 `registry.lookup('html','pdf')`。
- **convert(input, 'pdf', params, outputPath)**：
  1. 查 `src→html` converter，跑到 `tmpPath = tmpdir()/convbox-chain-<pid>-<perf.now()>.html`；
  2. 查 `html→pdf` converter，从 tmpPath 跑到最终 outputPath；
  3. `finally` 删 tmpPath（无论成败）。
  4. 任一步 converter 查不到 → 抛 `链式转换缺少 <src>→html 或 html→pdf 步骤`；子步抛错 → 包一层阶段信息 `doc→pdf 第N步失败：<原错误>`。
- **进度**：粗粒度两段——第一步 onProgress 映射 0–50%，第二步映射 50–100%。不追求精确。
- **装配**（`index.ts`）：先 `r.register(new HtmlPdfConverter(printToPdf))`，再 `r.register(new ChainedConverter(r))`；ChainedConverter 懒查 html→pdf，故注册先后无影响，但保持顺序清晰。

### 3.2 IcoConverter 契约

- **directions**：`READABLE.flatMap(s => [[s,'ico']])` —— 所有可读图像源 → ico。
- **convert**：sharp 读输入 → `.png()` 出 buffer → 拼 ICO 容器：
  - **顺手抽共享 helper**：image-converter 里「读输入（bmp 走 ffmpeg→png 中转、svg 栅格化）」是内联逻辑，IcoConverter 会原样复用 → 提取 `readImageToSharp(inputPath, engines)`（或 `toPngBuffer`）供两者共用，避免重复。
  - ICONDIR：`reserved(2B=0) + type(2B=1) + count(2B=1)`
  - ICONDIRENTRY(16B)：`w,h(各1B,0=256), colors(1B=0), reserved(1B=0), planes(2B=1), bpp(2B=32), size(4B=png.length), offset(4B=22)`
  - payload：PNG buffer 原样。
- **单图单尺寸**（输入原尺寸，不重采样）。多尺寸（16/32/48/256）留后续。
- 非 RGBA 输入：sharp `.png()` 默认能存，alpha 缺失由 sharp 处理，无需额外 flatten。

### 3.3 SubtitleConverter 契约

- **directions**：`SUB` 两两互转。
- **convert**：`spawn(ffmpeg, ['-y', '-i', input, ...codecArgs(src,tgt), outputPath])`；默认不加 `-c:s` 让 ffmpeg 自选，失败兜底表（如 ass 出需 `-c:s ass`）。stderr 收尾上报。

## 4. 同步点（新增格式必须同步的 3 处）

功能链路本身不用动——转换目标下拉已走 `registry.targetsFrom(srcExt)` → IPC `supportedTargets`，**注册即生效**。需手动同步的是展示与默认值：

| 文件 | 改动 |
|---|---|
| `renderer/defaults.ts` | IMAGE +`heic`；DOC +7 新；新增 `SUBTITLE=['srt','vtt','ass','ssa','sub']`；`Domain` 类型 +`'subtitle'`；`domainOf` 返回 `'subtitle'`；`defaultParams` subtitle 返回 `undefined`。 |
| `renderer/recommend.ts` | `heic→['jpg']`；`srt/vtt→['vtt'/'srt']`、`ass/ssa/sub→['srt']`；新文档保留默认兜底。 |
| `renderer/components/FormatsPanel.vue` | **改数据驱动**：GROUPS 从一份共享常量（或 `supportedTargets`）派生，根除「展示墙过时」顽疾——当前已漏 ogg/opus/aac/webm/tif/svg。 |

## 5. 错误处理 / 边界

- **pandoc `-f/-t` 显式**：扩 `DOCS` 后 convert 改为 `pandoc input -f <srcId> -t <tgtId> -o output`，避免个别格式（asciidoc/org 有变体）嗅探失败。格式 id 映射表见 §2①。
- **ChainedConverter 中间文件**：`tmpdir()` + pid+perf.now 命名，`finally` 清理；进程崩溃残留可接受（tmpdir 系统清理）。
- **heic 解码失败**友好报错：指向「可能是 HEICS/HEVC 动图或旧版 HEIF 变体」。
- **ico 仅 PNG-based**：非 RGBA 由 sharp `.png()` 兜底；超大图（>256）照原尺寸存，Windows 会缩放显示。
- **字幕 codec 兜底**：维护 `src→tgt → ['-c:s', codec]` 小表，默认空（ffmpeg 自选），仅已知需要的方向显式。
- **pptx 读入**：pandoc 读 pptx 有限（丢格式），仍注册为源——能转出文本/结构即有价值，不强求保真。

## 6. 测试

沿用现有 vitest 单测 + e2e + bench 三件套。

- **单测**：
  - `SubtitleConverter`：stub 引擎，验证 ffmpeg 参数拼装与 `-c:s` 兜底表命中。
  - `IcoConverter`：stub sharp 出定长 PNG buffer，验证产出 buffer 的 ICO magic（`00 00 00 00 01 00 01 00`）+ ICONDIRENTRY offset=22 + payload 一致。
  - `ChainedConverter`：注入假 registry（lookup 返回两个 stub converter），验证①两步顺序调用②tmp 文件 finally 清理③第一步失败不调第二步且抛带阶段信息④查不到 converter 抛清晰错误。
  - `doc-converter`：验证 `-f/-t` 带入正确格式 id。
- **e2e**：`listFiles`/`classifyPaths` 能识别 `.heic/.srt/.odt/.pptx/.ipynb`（扩既有 e2e 样本目录）。
- **bench**：`scripts/bench.ts` 扩样本覆盖 heic→png、md→pdf、srt→vtt，量回归基线。
- **真机冒烟**（手测清单，实现后逐条过）：pandoc 每个新格式至少 1 次 round-trip（md→odt→md、md→pptx、rst→html、org→docx、typst→pdf、ipynb→md、asciidoc→html）；heic→png 用真实 iPhone 样张；srt↔vtt↔ass 三角互转；ico 在 Windows 资源管理器能正确显示图标。

## 7. 风险

- **sharp heic 解码覆盖面**：预编译版 libheif 能解主流 HEIC/HEIF，但 HEICS 动图、部分旧变体可能失败——已在错误信息提示，不阻断。
- **pandoc 个别格式保真度**：pptx 读入、复杂 docx 样式可能丢格式——这是 pandoc 固有局限，非 bug，文档注明。
- **FormatsPanel 数据驱动改造**若从 registry 派生，registry 在 main 进程、FormatsPanel 在 renderer——需经 IPC 取一次「全量支持矩阵」或维护一份 shared 常量。倾向 **shared 常量**（`src/shared/formats.ts`），core 与 renderer 共用，避免新 IPC 往返。

## 8. 实现顺序建议（供写 plan 参考）

1. core：`shared/formats.ts` 常量集中（IMAGE/VIDEO/AUDIO/DOC/SUBTITLE + domainOf 提到这里，defaults.ts 改引用）。
2. ① doc-converter DOCS +7 + `-f/-t`，单测。
3. ④ IcoConverter + heic 入 READABLE，单测。
4. ② SubtitleConverter，单测。
5. ③ ChainedConverter + registry 注入装配，单测。
6. 同步 defaults/recommend + FormatsPanel 数据驱动。
7. e2e/bench 扩样本 + 真机冒烟清单逐条过。
8. 打包验证（vendor 未变，跑 `dist:win` 确认 heic/sharp 解码随包可用）。
