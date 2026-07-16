# ConvBox 文件夹审阅弹窗 — 设计文档

- **日期**：2026-07-16
- **状态**：已确认，待写实现计划
- **项目目录**：`E:\claude\convbox\`

## 1. 问题与目标

当前"选择文件夹"把整个目录的文件一股脑塞进 `pending`，而 `App.vue` 用 `sourceExt = pending[0]?.ext` 只按**第一个文件的类型**提供目标格式（`ParamPanel`）。混合类型文件夹（图片+视频+文档混在一起）因此无法正确处理：所有文件被当成同一类型。

**目标**：选择/拖入文件夹后，弹出一个**审阅清单**，逐个勾选是否转换、为每个文件单独选目标格式，并提供"按类型批量设目标"。拖入单个/多个**文件**维持现有快流程不变。

## 2. 交互流程

1. **触发**：点击"选择文件夹"（返回文件夹**路径**）；或拖入文件夹（DropZone 识别为目录）→ 打开 `FolderReviewModal`。
2. **弹窗内容**：
   - 标题：文件夹名。
   - `☐ 包含子目录` 勾选框（默认不勾；勾上则递归）。
   - `[全选][全不选]` 按钮。
   - 文件清单（每行见下）。
   - 按类型批量条（见下）。
   - `[取消] [添加 N 项到队列]`。
3. **每行**：`☑ 文件名  (大小)  → [目标格式 ▾]`
   - 目标下拉选项 = `supportedTargets(ext)`；默认填 `recommendTarget(ext, supported)`。
   - 不可转的扩展名（无 supportedTargets，如 `.txt` 当无文档目标时、`.exe`）→ 整行**置灰、勾选禁用**、标注"(不支持)"。
4. **包含子目录**勾选状态变化 → 重新枚举（显示 loading）；重枚举后**按 path 精确匹配**恢复该路径原有的勾选状态与目标选择（路径不再存在的行丢弃）。
5. **按类型批量**：清单里出现的每种源扩展名给一个控件 `所有 jpg → [webp ▾] [应用]`，点"应用"把该类型所有**已勾选**行的目标一次性设成所选值。
6. **添加到队列**：每个勾选行 `addTask(path, ext, [{ targetExt: 该行选中目标 }])`（单目标），关闭弹窗。

## 3. 组件改动

| 组件 | 改动 |
|---|---|
| `FolderReviewModal.vue`（新增） | 弹窗本体：清单渲染、行勾选、行目标下拉、全选/全不选、按类型批量、递归开关、loading、添加/取消。 |
| `DropZone.vue`（改） | 选文件夹/拖文件夹时 emit `folder-picked(path)`；拖入时区分文件 vs 文件夹（文件走原 `files-dropped`，文件夹走 `folder-picked`）。 |
| `App.vue`（改） | 持有 `reviewFolder: ref<string \| null>`，监听 `folder-picked` 打开弹窗；弹窗 `added` 后 `store.refresh()`。 |
| `ParamPanel.vue` / 现有拖文件流 | **不动**。 |

## 4. IPC / 数据

- **新增** `dialog:listFiles(folderPath, recursive): Promise<FileEntry[]>`
  - main 读 fs；`recursive=false` 只读顶层，`true` 递归。
  - 返回 `FileEntry = { path: string; name: string; size: number; ext: string }`（size 供显示）。
  - 读不动的条目跳过（沿用现有 catch 模式）。
- **新增** `dialog:classifyPaths(paths): Promise<{ files: string[]; folders: string[] }>`
  - 供 DropZone 区分拖入的是文件还是目录（渲染端无 fs）。
- **改** `dialog:pickFolder`：由"返回文件路径数组"改为"返回选中的文件夹**路径**（或 null）"，枚举交给 `listFiles`。
- 复用 `conv:supportedTargets`、`conv:addTask`。
- `FileEntry` / 相关类型放 `src/shared/api.ts`。

## 5. 参数取舍（关键决策）

弹窗添加的文件使用**每域合理默认参数**，**不在弹窗暴露高级参数**：

| 域 | 默认参数 |
|---|---|
| image | `{ quality: 80 }`（AVIF 经 ImageConverter 默认 effort 2） |
| video | `{ crf: 23, preset: 'medium', audioBitrate: '128k' }` |
| audio | `{ bitrate: '192k' }` |
| doc | 无 |

**理由**：混合列表各域参数不同，弹窗里塞参数 UI 会很乱；高级调参仍走 `ParamPanel` 的单类型拖拽流。这符合 YAGNI，留作后续按需扩展。

## 6. 边界情况

- **空目录 / 无支持文件**：弹窗显示"无支持的文件"，禁用"添加"。
- **超大目录（上千文件）**：v1 用简单列表；虚拟化 / 条数上限列为后续（**范围外**）。
- **递归切换**：loading 态；重枚举后尽量保留仍存在路径的勾选与目标选择。
- **权限/读取错误**：跳过不可读条目（不中断整批）。
- **拖文件夹识别**：拖入的目录条目经 `classifyPaths` 归类，触发弹窗。
- **文件 + 文件夹混合拖入**：文件走原 `files-dropped`（进 pending）；每个文件夹依次打开审阅弹窗（一次一个，关一个开下一个）。

## 7. 测试策略

- **core 纯函数**：抽 `listEntries(folder, recursive)`（枚举逻辑，与 Electron 解耦）单测覆盖：顶层 flat、递归、跳过不可读、ext 派生、size 读取。
- **复用**：`recommend.ts` 的默认目标逻辑（已有测试）保证行默认值正确。
- **e2e（可选）**：Playwright 驱动打开弹窗 → 勾选 → 添加 → 队列出现对应任务。

## 8. 范围外（明确不做）

- 弹窗内的高级参数 UI（quality/crf/preset 等微调）。
- 每文件多目标（一文件转多格式）——弹窗内每文件单目标下拉；多目标仍走现有拖文件流。
- 超大目录的虚拟化 / 搜索过滤。
- 递归深度的限制配置（v1 不限深，靠用户自行判断）。
