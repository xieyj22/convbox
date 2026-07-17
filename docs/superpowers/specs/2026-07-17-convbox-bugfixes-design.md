# ConvBox 自检待修项 — 设计文档

- **日期**：2026-07-17
- **状态**：已确认，待写实现计划
- **项目目录**：`E:\claude\convbox\`

## 1. 问题与目标

2026-07-16 自检发现的 4 个待修项。复核代码后：

- **Bug ③（并发数显示不符）已修复**：`stores/tasks.ts:60-61` 初始化时把持久化并发值同步到 main 队列（UX 波次提交，在自检笔记之后）。显示值=实际值，无需再动。

本轮修剩余 3 个，全部集中在 task-queue / output-naming / converter 层：

| Bug | 现象 | 根因位置 |
|---|---|---|
| ① 取消不杀进程 | 长视频中途取消，ffmpeg 照跑完 | `task-queue.cancel` 仅入 canceled 集；`run()` 只在目标之间检查（task-queue.ts:139），转换中途无法打断 |
| ② 同名输出 TOCTOU | 并发+共享 outDir+源同名→后写覆盖先写 | `computeOutputPath` existsSync check-then-return（output-naming.ts:26/31），无预留 |
| ④ 进度刷屏 | 长转换 IPC/render 抖动 | ffmpeg 每行 progress 都 emit（task-queue.ts:151） |

**目标**：取消能真正杀死底层进程；并发同名输出不互相覆盖；进度事件不再洪流。不改公共 IPC 契约（`src/shared/api.ts`）、不改任务状态机语义。

## 2. 设计

### 2.1 Bug ① 取消杀进程 — `Converter.convert` 增 `AbortSignal`

- `Converter.convert` 签名加第 6 参 `signal?: AbortSignal`（可选，向后兼容）。
- `TaskQueue`：每任务建 `AbortController`，存 `private controllers = new Map<string, AbortController>()`；`run()` 把 `controller.signal` 传入 convert；`cancel(id)` 调 `this.controllers.get(id)?.abort()`（同时维持现有 canceled 集逻辑——abort 触发进程退出→convert reject→run 的 catch 见 canceled.has(id)→标 canceled）。
- spawn 型 converter（`audio-video` / `doc` / `subtitle`）：监听 signal，abort 时 `child.kill()`；进程 close 后移除监听。被 kill 的进程退出码非 0→convert reject，符合预期。
- `image` / `ico`（sharp 单次快） / `chained`：接收 signal 但不强用；chained 透传给两子步，abort 在步骤间生效即可。sharp 操作无法中途取消，但图像转换通常 <1s，可接受。

### 2.2 Bug ② 同名输出 TOCTOU — 进程内路径预留

- `NamingOptions` 加可选 `isReserved?: (path: string) => boolean`；`computeOutputPath` 选路径时，候选项若 `existsSync || isReserved?.(path)` 则跳到下一后缀。保持纯函数，既有测试不破（isReserved 默认 undefined）。
- `TaskQueue` 加 `private reserved = new Set<string>()`。`run()` 在**同步块**内（computeOutputPath 与 set.add 之间无 await——JS 单线程保证并发任务不交错）选路径并 `reserved.add(finalPath)`；任务终结（done/failed/canceled 的 finally）`reserved.delete(finalPath)`。
- 效果：并发两任务同源同 outDir 时，第二个 computeOutputPath 见第一个已 reserved→自动选 `foo_1.png`。

### 2.3 Bug ④ 进度刷屏 — 增量节流

- `run()` 的 onProgress 包装内按任务记 `lastEmitted`（初始 -Infinity）；仅当 `p - lastEmitted >= 2` 才更新 task.progress 并 emit；同时更新 lastEmitted。
- **始终 emit** 的不变量：running 开始（progress 0）、每个 target 完成的边界 emit（task-queue.ts:155-159）、done（100）、failed、canceled。这些不受节流影响。
- 效果：把 ffmpeg 每行 progress 的洪流降到每任务最多 ~50 次 emit。

## 3. 测试

- **Bug ②**：`output-naming.test.ts` 加用例——`isReserved` 回调使 computeOutputPath 跳过被预留路径选下一后缀。`task-queue.test.ts` 加并发用例——同 outDir 两同源任务，产物分别为 `x.png` 与 `x_1.png`（不覆盖）。
- **Bug ④**：`task-queue.test.ts` 加用例——converter 报告 100 次 0→99 的 fraction，队列 emit 的 ProgressEvent 数远小于 100（≤约 50），且最终 done 事件 progress=100 始终发。
- **Bug ①**：`audio-video-converter.test.ts` 或 `task-queue.test.ts` 加用例——起一个 10s testsrc 转换，500ms 后 cancel，断言 convert promise 在远小于 10s（如 ≤3s）内 settle（reject），证明进程被杀而非跑满。
- 全量 `npm test` + `npm run typecheck` 绿。

## 4. 非目标

- sharp 图像转换的中途取消（无法做到，且耗时短可接受）。
- 跨进程/跨实例的 TOCTOU（仅单进程内预留；多实例同 outDir 仍可能冲突，非本轮场景）。
- Bug ③（已修）。
- 持久化 reserved 集跨重启（进程内即可）。
