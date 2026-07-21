# ConvBox v2 引擎扩展 — 设计文档

- **日期**：2026-07-21
- **状态**：已确认，待写实现计划
- **项目目录**：`E:\claude\convbox\`
- **分支**：`feat/mvp`（承接 `2f0ff0c` 收尾提交）

## 1. 问题与目标

memory 记的 v2 远期待办四项：full ffmpeg / soffice Office 互转 / chromium html↔pdf / Mac dmg 打包。2026-07-21 探查代码与机器环境后，真实状态大反转：

| 待办 | 真实状态 | 本次处置 |
|---|---|---|
| full ffmpeg（webm/opus/libvpx） | 🟢 已满足。当前 gyan.dev "essentials" build 实则含 libvpx/libvpx-vp9/libopus/libx265/libaom/libmp3lame（`ffmpeg -encoders` 实测）。webm(vp9+opus) 测试本就在过 | **不再换二进制**；改为把**已内置但未接线**的 hevc/av1 编码器接进 VideoParams |
| chromium html↔pdf | 🟡 半废弃。html→pdf 已用 Electron `printToPDF`（本就是 Chromium）跑通且有真机测试；pdf→html 才是缺向，但 chromium 帮不上，需 PDF 解析工具 | **只补 pdf→html**，用 poppler `pdftohtml` |
| soffice Office 互转 | ✅ 真正可做、最有价值。`soffice.exe` 已装（`C:\Program Files\LibreOffice\program\`） | **核心特性**：新增 `OfficeConverter`，接管原生 Office 簇互转 |
| Mac dmg 打包 | 🔴 环境阻断。当前 Windows，无法产 macOS 包 | **只备不跑**：electron-builder mac 配置 + GitHub Actions macOS workflow，留待 Mac/CI 出包 |

**目标**：在不破坏现有架构（四层 + `Converter` 接口 + `ConverterRegistry` last-wins 路由 + `EnginePaths` + `shared/formats.ts` 单一来源）前提下，新增 soffice Office 引擎、接线 hevc/av1、补 pdf→html、备 Mac 出包管线。全 TDD，沿用既有真机测试模式。

**非目标**：不替换 ffmpeg 二进制；不实现 pdf→html 之外的反向 PDF 转换；不在本机产出 Mac dmg；不引入引擎运行时选择 UI（soffice/pandoc 分工在注册期静态划定）。

## 2. 设计

### 2.1 引擎模型：全必需 → 必需 + 可选

当前 `locateEngines`（`src/core/engine-locator.ts`）找不到 ffmpeg/ffprobe/pandoc 即 throw。soffice 是系统装（**不打包**，~350MB 过大），poppler **打包**（~30MB，与 ffmpeg/pandoc 同 vendor 模式）。二者都应为**可选引擎**——缺失不崩、相应方向不注册。

- `EnginePaths` 加可选字段：`soffice?: string`、`pdftohtml?: string`。
- `locateEngines` 改：必需引擎（ffmpeg/ffprobe/pandoc）缺失仍 throw；可选引擎缺失返回 `undefined`，不报错。
- 启动期（`src/main/index.ts` 装配处）：soffice 在 → 注册 `OfficeConverter`；不在 → 不注册（FormatsPanel 自然不显示 Office 方向）。pdftohtml 同理注册 `PdfHtmlConverter`。
- 渲染端 `FormatsPanel` 对 Office 簇：若 `supportedTargets` 返回空，已自动不显示；额外在 README 注明"Office 互转需装 LibreOffice"。不新增 IPC 探测（YAGNI）。

### 2.2 soffice `OfficeConverter`（核心）

**分工（用户定：soffice 接管原生 Office 簇）**：

- `shared/formats.ts`：新增 `OFFICE = ['docx','pptx','odt','rtf','xlsx','ods','odp','csv']`；从 `DOC` **移除** `{docx, odt, pptx, rtf}`（它们归 OFFICE），`DOC` 留纯文本类 `{md, html, epub, txt, latex, rst, org, typst, ipynb, asciidoc}`。
- 新增域类型 `'office'`，`domainOf` 同步识别 OFFICE。`FORMAT_GROUPS` 加"Office"组。
- `DocConverter.buildDirections()` 自动基于新的 `DOC`（纯文本簇）生成 pair——**干净划界，不靠注册顺序**：被移走的 docx/pptx/odt/rtf pair 从 DocConverter 自然消失，由 OfficeConverter 接管，registry 无重叠。
- **跨簇桥全归 pandoc（双向）**：`md→docx`、`html→docx` 等 `DOC→OFFICE`，以及 `docx→md`、`docx→html`、`docx→txt` 等 `OFFICE→DOC`，均由 DocConverter 声明。理由：pandoc 擅长 Office↔纯文本（文本抽取/生成），soffice 转纯文本质量差。故 DocConverter 方向 = `DOC×DOC ∪ DOC↔OFFICE`（纯文本互转 + 纯文本↔Office 双向）；OfficeConverter 方向 = `OFFICE×OFFICE ∪ OFFICE→{pdf}`。两集合无交集（pdf 不在 DOC/OFFICE 内）→ registry 零重叠。
- **零回归校验**：旧设计 docx∈DOC 时 `docx→md`(pandoc)/`docx→pptx`(pandoc 有损)/`docx→pdf`(html 链) 均可；新设计 `docx→md`(pandoc, OFFICE→DOC)/`docx→pptx`(soffice, 保真↑)/`docx→pdf`(soffice 直出, 保真↑)——无回归且质量提升。

**`OfficeConverter` 实现**（`src/core/converters/office-converter.ts`）：

```
directions = OFFICE×OFFICE（去自身） ∪ OFFICE×{pdf}
convert(input, tgt, params, outputPath, onProgress?, signal?):
  tmpdir = mkdtemp('convbox-lo-')
  profile = file:///<tmpdir>/profile-<id>     // 避免共享 profile 锁
  args = ['--headless','--norestore','-env',`UserInstallation=${profile}`,
          '--convert-to', tgt, '--outdir', tmpdir, input]
  // 模块级 mutex：await 进锁 → spawn soffice → close → 解锁（Office 之间串行）
  产出 = join(tmpdir, basename(input 去扩展) + '.' + tgt)
  rename(产出, outputPath)；finally rmrf(tmpdir)
```

- **并发**：LibreOffice headless 并发不可靠（单例/profile 锁）。OfficeConverter 内置**模块级 Promise mutex**——所有 soffice 调用串行。图像/视频/文档(pandoc)转换仍按队列并发，只有 Office 之间互斥。
- **取消**：与其它 spawn converter 一致，`abortOnSignal(p, signal)`（Bug① 既有机制）。
- **doc→pdf 链路**：Office 簇→pdf 现由 soffice 直出（保真优于 html 中转）；`ChainedConverter`（md→html→pdf）继续服务纯文本格式，不变。
- **filter 兜底**：多数格式 `--convert-to <ext>` 即可；若 bench 发现某些（如 xlsx 写特定版本）需显式 filter，加 `FILTER_ID` 映射（实测后补，非先验）。

### 2.3 hevc/av1 接线（小）

- `VideoParams`（`src/core/types.ts`）加 `encoder?: 'x264' | 'x265' | 'av1'`，默认 `'x264'`。
- `AudioVideoConverter` 非 webm 分支按 encoder 选 `libx264`/`libx265`/`libaom`；webm 分支不变（仍 vp9+opus）。av1（libaom）显著慢，ParamPanel 下拉标注"慢"。
- **方向表不变**：hevc/av1 装在 mp4/mkv 容器里，由 encoder 参数控制，**不新增容器扩展名**（避免 directions 爆炸）。defaults/ParamPanel/预设同步加 encoder 选项。

### 2.4 pdf→html `PdfHtmlConverter`

- 新 `vendor/poppler-win64/pdftohtml.exe`；`scripts/fetch-poppler.sh` 走 GitHub release（`oschwartz10612/poppler-windows`）+ gh-proxy 镜像（沿用 ffmpeg 镜像坑经验，[[electron-packaging-mirror-workaround]]）。
- `EnginePaths.pdftohtml` 指向它（可选，缺失不注册）。
- `PdfHtmlConverter`（`src/core/converters/pdf-html-converter.ts`）：directions `[[pdf, html]]`。`pdftohtml -s -n -i <input> <outprefix>`（单文件 HTML、隐藏、保留图片）→ 产出 `<outprefix>.html` 移到 outputPath。finally 清 tmp。
- 仅做 **pdf→html 单向**，有损提取（pdftohtml 输出较朴素），README 注明。

### 2.5 Mac dmg（只备不跑）

- `package.json` 的 `build` 块加 mac 配置：`target: ['dmg','zip']`、`hardenedRuntime: true`、`mac.identity: null`（ad-hoc 签名，免 Apple Dev ID；用户后续可替换正式身份做 notarize）。
- 新 `.github/workflows/build-mac.yml`：`macos-latest` runner → 装 npm 依赖（npmmirror）→ `electron-vite build` → `electron-builder --mac` → upload dmg/zip artifact。
- **本机不跑**（Windows 无 macOS 出包能力）；引擎在 mac 上需另行获取（ffmpeg/pandoc mac 二进制 + 系统 LibreOffice），workflow 内补 vendor 拉取步骤或文档说明。

## 3. 测试策略（TDD，真机模式）

每个新 converter 仿 `audio-video-converter.test.ts`：先写测（RED，模块不存在）→ 实现（GREEN）。用真引擎（本机已装 soffice/将装 poppler）。

- **OfficeConverter**：docx→pdf（`%PDF` 头）、docx→pptx（PK zip 头）、xlsx→csv（文本内容）；partition 测（`registry.lookup('docx','pptx')` 命中 OfficeConverter；`lookup('md','docx')` 与 `lookup('docx','md')` 均命中 DocConverter——锁死双向跨簇桥归 pandoc）；mutex 测（并发两次 soffice 调用串行，无交错）。
- **PdfHtmlConverter**：pdf→html（`<html` 头 + 含文本片段）。
- **hevc/av1**：扩 audio-video-converter 测——`mp4→mkv` 传 `encoder:'x265'` 验可生成且 ffprobe 认 hevc；`encoder:'av1'` 同理（可选，因慢）。
- **EngineLocator**：扩测——可选引擎缺失返回 `undefined` 且不 throw。
- **bench**：自动枚举新方向；OFFICE×OFFICE + OFFICE→pdf 全绿（soffice 在 CI 可能没有 → bench 需对 soffice 缺失 graceful skip，仿 heic fixture-skip 模式）。
- **e2e**：本机（已装 LO）加一条 OfficeConverter 真机冒烟（docx→pdf）。

## 4. 涉及文件清单

| 改动 | 文件 |
|---|---|
| 可选引擎模型 | `src/core/engine-locator.ts`、`src/main/index.ts`（装配） |
| OFFICE 域 + DOC 拆分 | `src/shared/formats.ts` |
| DocConverter 方向收窄 | `src/core/converters/doc-converter.ts` |
| 新 OfficeConverter | `src/core/converters/office-converter.ts`（+ mutex） |
| hevc/av1 | `src/core/types.ts`、`src/core/converters/audio-video-converter.ts`、`src/renderer/src/defaults.ts`、`ParamPanel.vue` |
| 新 PdfHtmlConverter | `src/core/converters/pdf-html-converter.ts` |
| poppler 获取 | `scripts/fetch-poppler.sh`、`vendor/poppler-win64/`（gitignored） |
| Mac 出包 | `package.json`、`.github/workflows/build-mac.yml` |
| 测试 | `tests/core/office-converter.test.ts`、`pdf-html-converter.test.ts`、扩 `engine-locator`/`audio-video-converter`、`tests/e2e/` |
| 文档 | `README.md`（Office 需 LO、pdf→html 有损、Mac 出包说明） |

## 5. 实施顺序与风险

**顺序**：① 引擎模型改必需/可选（地基）→ ② OfficeConverter（核心价值，含 mutex）→ ③ hevc/av1 接线（小、独立）→ ④ PdfHtmlConverter + poppler 获取 → ⑤ Mac 配置/workflow（不跑）。每步独立 TDD + typecheck，可单独提交。

**主要风险**：
- **soffice 并发/锁**：mutex 串行是已知妥协，批量 Office 转换会慢；可接受（Office 转换本就非高频批处理）。
- **soffice 输出文件名/位置**：靠 `--outdir` + basename 预测，若个别 filter 产出多名/异名，rename 落空——以 bench 枚举兜底发现。
- **DOC 拆分波及面**：`DocConverter` 方向改变会影响 `FormatsPanel` 展示与既有 doc 转换路径，需 bench 全量回归确认纯文本互转无回归。
- **Mac 引擎在 mac runner 的获取**：workflow 需补 mac 版 ffmpeg/pandoc/pdftohtml 拉取，可能踩镜像坑；不在本机验证，留作 CI 调试项。
