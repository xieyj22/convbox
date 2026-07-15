# ConvBox 设计文档

- **日期**：2026-07-15
- **状态**：已确认，待制定实现计划
- **项目目录**：`E:\claude\convbox\`
- **定位**：一个开箱即用、专注**批量文件格式转换**的桌面工具，覆盖文档 / 图片 / 音频 / 视频 四大类，拖进去就能转。

---

## 1. 概述

ConvBox 是一个**单功能聚焦**的格式转换软件：只做转换，不做编辑、不做 OCR、不做 AI 处理、不做云同步。这就是"轻量化"在本项目中的产品含义——不是追求最小安装包（全能转换必然引入 ffmpeg 等重型依赖），而是**功能边界清晰、界面干净、转换时不卡机**。

它区别于作者已有的两个项目：

- **MDFlow**（Tauri2+Vue3+pandoc+Typst）：以 Markdown 为中心的文档转换。
- **md2pdf_app**（pandoc 批量）：PDF/DOCX/HTML/EPUB 转换。

ConvBox 是**通用全能转换器**：不限源格式，多对多互转，覆盖四大媒体类型。

## 2. 目标与非目标

### 目标
- 覆盖四大类常见格式的互转（详见格式矩阵）。
- **拖拽批量** GUI 为主交互方式，体验做到位（实时进度、失败隔离、批量改格式、一文件多目标）。
- 提供 **CLI**，可脚本化/批量调用，且与 GUI 行为一致。
- 跨平台：**Windows + macOS** 双平台开箱即用（引擎全部打包）。
- 转换核心层与 Electron 解耦，GUI 与 CLI 共用同一套转换逻辑。

### 非目标（明确不做）
- 文件编辑器（裁剪、拼接、调色等）。
- OCR / 文字识别。
- AI 增强（超分、降噪、智能压缩等）。
- 云端转换、账号系统、在线同步。
- Linux 平台（v1 不做，架构上预留可能性）。
- 完美还原型 `PDF → 可编辑 docx`（物理上质量有限，仅提供尽力而为方向）。

## 3. 典型用户故事
1. 拖入 20 张 `.bmp`，一键全转 `.png`，输出到指定目录。
2. 拖入一段 `.mov`，转 `.mp4`，顺带压一份 `.webm` 用于网页。
3. 拖入一沓 `.wav` 录音，批量转 `.mp3`（192kbps）。
4. 拖入 `report.md`，转 `.docx` 和 `.pdf` 两份。
5. 命令行 `convbox *.wav -o mp3 --bitrate 192` 跑批处理脚本。

## 4. 总体架构（四层 + 引擎包）

```
┌─────────────────────────────────────────────┐
│  Renderer (Vue3 + Vite)                      │  GUI 主界面
│  拖拽区 / 任务列表 / 参数面板 / 输出设置       │
└──────────────────┬──────────────────────────┘
                   │ IPC（task 进度事件回流）
┌──────────────────┴──────────────────────────┐
│  Main (Electron main, Node)                  │  窗口 / IPC / 生命周期
│  WindowManager · IpcBridge · TaskService     │
└──────────────────┬──────────────────────────┘
                   │ 调用
┌──────────────────┴──────────────────────────┐
│  Conversion Core（纯 Node 模块，与 Electron 解耦）│  可被 CLI 复用
│  TaskQueue · ConverterRegistry · EngineLocator │
│  ProgressParser · 各领域 Converter            │
└──────────────────┬──────────────────────────┘
                   │ spawn
┌──────────────────┴──────────────────────────┐
│  Engine Bundle（sidecar，按平台打包）          │
│  ffmpeg · pandoc · soffice(libreoffice) · magick│
└─────────────────────────────────────────────┘
```

**最关键的设计决策**：转换核心层（Conversion Core）是**纯 Node 模块，零 Electron 依赖**。Main 进程和 CLI 都只是它的调用方。这保证：
- GUI 与 CLI 行为完全一致（同一套转换逻辑）。
- 核心层可独立单测，无需启动 Electron。

### 4.1 核心层组件

| 组件 | 职责 |
|---|---|
| `ConverterRegistry` | 按 `(源扩展名, 目标扩展名)` 路由到具体 converter；是格式的"总目录"，声明所有支持的方向 |
| `TaskQueue` | 并发控制（默认 = CPU 核数−1，可调）、优先级、**失败隔离**（单文件挂掉不阻塞批次）、暂停/继续/取消 |
| `EngineLocator` | 定位打包的引擎二进制路径：dev 时用 `vendor/` 或系统 PATH，打包后用 `process.resourcesPath/engines/<platform>/` |
| `ProgressParser` | 解析 ffmpeg / pandoc / soffice 的 stderr 输出，归一化为 0–100% 进度事件 |
| `AudioVideoConverter` | ffmpeg 音视频转换，封装常用参数（分辨率/码率/编码器/采样率） |
| `ImageConverter` | sharp 为主（jpg/png/webp/avif/gif/bmp/tiff），HEIC/SVG 回退 ImageMagick |
| `DocConverter` | pandoc 结构化文档互转（md/html/docx/epub/rtf/txt/latex） |
| `OfficeConverter` | LibreOffice headless（soffice）做 docx/xlsx/pptx/odt/pdf 导出 |
| `HtmlPdfConverter` | chromium 无头打印 html→pdf（高保真） |

### 4.2 任务模型

```ts
interface Task {
  id: string;
  inputPath: string;
  sourceExt: string;
  targets: TargetSpec[];     // 一个文件可转成多个目标格式
  status: 'queued' | 'running' | 'done' | 'failed' | 'canceled';
  progress: number;          // 0–100
  outputs: string[];         // 产出文件路径
  error?: string;            // 失败原因（中文友好）
  startedAt?: number;
  finishedAt?: number;
}
interface TargetSpec {
  targetExt: string;
  params?: Record<string, unknown>;  // 领域相关：视频{resolution,bitrate,codec}、图片{quality,scale}、pdf{pageSize}
}
```

### 4.3 数据流
拖入文件 → 按扩展名识别类型并分组 → 为每个文件预填推荐目标格式 → 用户调整目标格式与参数 → 创建 `Task` 入队 → `ConverterRegistry` 路由 → Converter 通过 `EngineLocator` spawn 引擎 → `ProgressParser` 解析进度并事件回流 UI → 完成（写 outputs）或失败（写 error，隔离）→ 全部结束后可选打开输出目录。

### 4.4 输出与命名约定
- **源文件永远保留**，转换只产出新文件，不删除/覆盖源。
- 输出文件名 = 源主名 + 目标扩展名（`report.docx → report.pdf`）。
- 输出目录：默认"同目录"或"指定目录"（GUI 可选；CLI 用 `--outdir`，缺省为源同目录）。
- **重名冲突**：目标已存在时，默认追加 `_1`、`_2`…（`report_1.pdf`），不静默覆盖；CLI 提供 `--overwrite` 显式覆盖。

## 5. 格式矩阵（齐全版 + 质量等级）

质量标记：★ = 高质量双向；◐ = 尽力而为 / 单向 / 质量有限。

| 领域 | 支持格式 | 引擎 | 质量 |
|---|---|---|---|
| 视频 | mp4 / mkv / webm / mov / avi / flv / ts 互转 | ffmpeg | ★ |
| 音频 | mp3 / wav / flac / aac / ogg / m4a / opus 互转 | ffmpeg | ★ |
| 图片 | jpg / png / webp / avif / gif / bmp / tiff 互转 | sharp | ★ |
| 图片 | heic / svg（解码或栅格化方向） | magick | ◐ |
| 文档（结构化） | md / html / docx / epub / rtf / txt / latex 互转 | pandoc | ★ |
| 文档（Office） | docx / xlsx / pptx / odt → pdf 及彼此互转 | soffice | ◐ |
| 网页↔PDF | html → pdf；pdf → html | chromium | ★ / ◐ |

**对用户的诚实承诺**（写进软件帮助文案）：
- 同领域互转（视频↔视频、音频↔音频、图片↔图片、结构化文档↔结构化文档）基本为 ★。
- `PDF → docx/html` 为 ◐：PDF 是"打印终点"，逆向需 OCR，质量有限，仅尽力而为。
- Office 二进制互转依赖 LibreOffice 渲染，版式可能有细微偏差。

**MVP 先做所有 ★ 方向**；◐ 方向进入 v2。

## 6. GUI 主界面设计（核心，重点）

### 6.1 布局（三栏）

```
┌──────────────────────────────────────────────────────────────┐
│  ConvBox                                  [设置] [─][□][×]    │
├────────────────┬─────────────────────────────────────────────┤
│  输出设置        │   任务列表                                    │
│ ┌────────────┐ │  ┌────────────────────────────────────────┐ │
│ │ 输出到:     │ │  │ 📄 report.docx  →  PDF    ▓▓▓▓▓░ 68%  ✓│ │
│ │ ○ 同目录    │ │  │ 🎵 song.wav     →  MP3    ▓▓▓░░░ 42%   │ │
│ │ ● 指定目录  │ │  │ 🖼️ logo.png     →  WEBP   ✓ 完成        │ │
│ │ [选择...]   │ │  │ 🎬 clip.mov     →  MP4    ⏸ 排队中       │ │
│ ├────────────┤ │  └────────────────────────────────────────┘ │
│ │ 并发: 3 ▾   │ │                                              │
│ │ ☑ 转完打开目录│ │   [＋ 拖入文件/文件夹到这里]                  │
│ ├────────────┤ │                                              │
│ │ 选中任务的   │ │   底部状态栏: 4 任务 · 1 完成 · 2 进行 · 1 排队│
│ │ 目标格式/参数 │ │                                              │
│ │ （动态出现）  │ │                                              │
│ └────────────┘ │                                              │
└────────────────┴─────────────────────────────────────────────┘
```

### 6.2 关键交互（"做好主界面"的具体落点）
1. **拖入即识别**：拖入文件/文件夹后按扩展名分组，每个文件预填"推荐目标格式"（如 `.wav→mp3`、`.mov→mp4`、`.bmp→png`、`.md→pdf`）。
2. **批量统一改格式**：多选文件，在右侧格式面板一键把它们的 target 改成同一种。
3. **一文件 → 多目标**：勾选多个目标格式（如一张图同时出 png+webp+avif），一次产出多份。
4. **每行实时进度条**：进度来自 `ProgressParser`；失败行变红显示错误，支持**单条重试**。
5. **参数面板按目标格式动态出现**：视频显示分辨率/码率/编码器；图片显示质量/缩放；PDF 显示页面大小。不相关参数不显示，保持界面干净。
6. **暂停 / 继续 / 取消**整条队列或单条任务。
7. **无障碍**：键盘导航、焦点环、高对比度、进度文字版、`reduceMotion` 不用震屏动画（复用 shutter-apocalypse 的无障碍经验）。

## 7. CLI 设计

复用转换核心层，用 `commander` 包装：

```
convbox video.mov -o mp4                  # 单文件
convbox *.wav -o mp3 --bitrate 192        # 批量 + 参数
convbox ./slides/ -o pdf --recursive      # 整目录递归
convbox img.png -o webp -o avif           # 一文件多目标
convbox list                              # 列出所有支持的转换方向
convbox list --from mov                   # 列出 mov 能转成什么
```

全局选项：`--concurrency <n>`、`--outdir <path>`、`--overwrite`、`--verbose`。
退出码：`0` 全部成功；`1` 部分失败；`2` 参数错误 / 引擎缺失。

## 8. 错误处理与日志
- 单文件失败**隔离**，批次继续；失败原因（中文友好，非原始 stderr）显示在任务行，可单条重试。
- 引擎超时控制（可配置，默认视频 30 分钟、其他 5 分钟）。
- 每次运行写日志到 `~/.convbox/logs/YYYY-MM-DD.log`，含每条命令的完整 argv 与退出码，便于排查。
- 引擎缺失 / 启动失败给**明确中文提示**与修复指引，不把原始 stderr 直接抛给用户。

## 9. 测试策略
- **转换核心层契约测试**：每个 ★ 方向准备一个小 fixture（3 秒 wav、小 png、小 mp4、短 md），断言输出文件存在且基本有效（图片能解码、音频有时长、文档非空）。
- **纯逻辑单测**：`ConverterRegistry` 路由、`TaskQueue` 并发与失败隔离、`EngineLocator` 路径解析、`ProgressParser` 解析。
- **CLI 冒烟**：子进程跑几条命令断言退出码与产物。
- **GUI 冒烟**：Playwright/Electron 驱动，验证拖入→转换→产物出现主流程（复用 shutter-apocalypse 的 playwright 经验）。
- 引擎二进制用**下载脚本**管理，不进 git（参考 MDFlow vendor 方案）。

## 10. 打包与跨平台（Win + Mac）
- `electron-builder` 出 Windows nsis 安装包 + macOS dmg。
- 引擎按平台分发：
  - ffmpeg：`ffmpeg-static`（npm，自带跨平台二进制）。
  - pandoc / soffice(LibreOffice) / magick(ImageMagick)：各平台二进制放 `resources/engines/<platform>/`，由下载脚本在构建前填充。
- **复用作者的坑经验**（已记录于 memory）：Electron 镜像（`ELECTRON_MIRROR`）、打包时 electron zip + nsis/winCodeSign 两镜像都要、`win-unpacked.tmp` 的 EPERM rename 解法。

## 11. 阶段划分（里程碑）

| 阶段 | 范围 | 验收 |
|---|---|---|
| **MVP** | 四层架构打通；图片互转（sharp）；GUI 主界面核心交互（拖入/列表/进度/失败隔离）；TaskQueue；单测框架 | 能拖入图片批量互转，进度正确，失败隔离工作 |
| **v1** | 音频/视频（ffmpeg + 进度解析）；文档（pandoc）；参数面板按格式动态化 | 四大类 ★ 方向可用 |
| **v2** | Office（LibreOffice）；html↔pdf（chromium）；CLI 完整；Win+Mac 打包 | 全格式 + CLI + 双平台安装包 |

## 12. 风险与缓解
| 风险 | 缓解 |
|---|---|
| 引擎二进制体积大（ffmpeg+libreoffice 可达 300MB+） | 已确认用户接受包大；libreoffice 是最大块，v2 才引入 |
| macOS 签名 / 公证（notarization）复杂 | v2 打包阶段处理；首版可先不签名（用户自用） |
| LibreOffice headless 启动慢、占资源 | v2 引入时做引擎常驻 / 池化 |
| ffmpeg 进度解析（无 duration 时） | 先 `ffprobe` 取 duration 再驱动进度条 |
| 跨平台路径与权限差异 | `EngineLocator` 统一抽象；集成测试覆盖双平台（CI 或本地双跑） |

## 13. 待决项（实现阶段再定）
- 前端 UI 组件库选型（轻量自绘 vs Element Plus 等）——倾向轻量，保持"界面干净"。
- 是否提供"转换预设"（如"网页友好 mp4"、"压缩 jpg 70%"）——倾向提供少量常用预设。
- 国际化范围——首版中文，架构上预留 i18n key。
- 是否支持转换历史 / 收藏常用转换——v2 评估。
