# ConvBox 自检待修项 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** 修 3 个自检 bug——取消不杀进程、同名输出 TOCTOU、进度刷屏（Bug③并发显示已修）。

**Architecture:** Bug②④ 收敛在 `output-naming.ts` + `task-queue.ts`；Bug① 给 `Converter.convert` 加可选 `AbortSignal`（向后兼容），queue 持 `AbortController` 映射，spawn 型 converter 监听 kill。不改 IPC 契约、不改任务状态机。

**Tech Stack:** TS、vitest、bundled ffmpeg/pandoc。

## Global Constraints

- 不改 `src/shared/api.ts`（IPC 契约）、不改 TaskStatus 状态机语义。
- `Converter.convert` 新参 `signal?: AbortSignal` **可选**——image/ico/chained 的 5 参实现仍满足接口（TS 允许省略尾部可选参；多余实参被忽略），本轮不改这三者。
- `computeOutputPath` 保持纯函数（新 `isReserved` 回调默认 undefined，既有测试不破）。
- 进度节流不吞掉不变量 emit：running 起、每 target 边界、done(100)、failed、canceled 始终发。
- 每任务 TDD（RED→GREEN），`npm test` + `npm run typecheck` 全绿后 commit，分支 feat/mvp。
- 测试约定：core 单测在 tests/core/*.test.ts。

参考：`docs/superpowers/specs/2026-07-17-convbox-bugfixes-design.md`

---

### Task 1: Bug② 同名输出 TOCTOU — 路径预留

**Files:**
- Modify: `src/core/output-naming.ts`（NamingOptions + isReserved）
- Modify: `src/core/task-queue.ts`（reserved Set + run() 预留/释放）
- Modify: `tests/core/output-naming.test.ts`、`tests/core/task-queue.test.ts`

**Interfaces:**
- Produces: `NamingOptions.isReserved?: (path: string) => boolean`。
- Produces: TaskQueue 内部 `reserved: Set<string>`（不公开）。

- [ ] **Step 1: Write failing test — output-naming**

在 `tests/core/output-naming.test.ts` 追加：

```ts
import { computeOutputPath } from '../../src/core/output-naming'
// （既有 import 保留；若文件已 import computeOutputPath 则不重复）

describe('computeOutputPath isReserved', () => {
  it('跳过被 isReserved 的路径，选下一后缀', () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-res-'))
    const src = join(dir, 'x.png')
    writeFileSync(src, '...')  // 源存在
    const reserved = new Set<string>([join(dir, 'x.jpg'), join(dir, 'x_1.jpg')])
    const out = computeOutputPath(src, 'jpg', {
      isReserved: (p) => reserved.has(p)
    })
    expect(out).toBe(join(dir, 'x_2.jpg'))
  })

  it('overwrite=true 时忽略 isReserved（用户显式覆盖）', () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-res2-'))
    const src = join(dir, 'x.png')
    writeFileSync(src, '...')
    const out = computeOutputPath(src, 'jpg', {
      overwrite: true,
      isReserved: () => true
    })
    expect(out).toBe(join(dir, 'x.jpg'))
  })
})
```
（按文件既有 import 补齐 `mkdtempSync/writeFileSync/tmpdir/join`——该测试文件已用这些。）

- [ ] **Step 2: Run RED**

Run: `npx vitest run tests/core/output-naming.test.ts`
Expected: FAIL（isReserved 未生效，返回 x.jpg/x_1.jpg 而非 x_2.jpg）。

- [ ] **Step 3: Implement output-naming**

改 `src/core/output-naming.ts` 的 `NamingOptions` 与 `computeOutputPath`：

```ts
export interface NamingOptions {
  outDir?: string
  overwrite?: boolean
  /** 并发 TOCTOU 修复：若给定，已被 in-flight 预留的路径也视为占用，选下一后缀。 */
  isReserved?: (path: string) => boolean
}

export function computeOutputPath(
  inputPath: string,
  targetExt: string,
  options: NamingOptions = {}
): string {
  const dir = options.outDir ?? dirname(inputPath)
  const base = basename(inputPath, extname(inputPath))
  const ext = '.' + targetExt.replace(/^\./, '').toLowerCase()
  const taken = (p: string) => existsSync(p) || options.isReserved?.(p) === true

  const direct = join(dir, `${base}${ext}`)
  if (options.overwrite || !taken(direct)) return direct

  let i = 1
  for (;;) {
    const candidate = join(dir, `${base}_${i}${ext}`)
    if (!taken(candidate)) return candidate
    i++
  }
}
```

- [ ] **Step 4: Run GREEN**

Run: `npx vitest run tests/core/output-naming.test.ts`
Expected: PASS（含既有用例）。

- [ ] **Step 5: Write failing test — queue 并发不覆盖**

在 `tests/core/task-queue.test.ts` 追加（用 fake converter + 真实 queue 并发）。参照该文件既有 fake converter 模式：

```ts
it('并发同源同 outDir 不互相覆盖（TOCTOU 预留）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'convbox-toctou-'))
  const src = join(dir, 'a.png'); writeFileSync(src, 'x')
  // 两个慢 converter，并发跑同源→同 outDir，共享 computeOutputPath 时机
  let resolve1!: () => void; const gate1 = new Promise<void>(r => (resolve1 = r))
  const slow: Converter = {
    directions: [['png', 'jpg']],
    async convert(_i, _t, _p, outputPath, _onProgress) {
      // 占住执行让两任务并发进入 computeOutputPath
      await Promise.race([gate1, new Promise<void>(rr => setTimeout(rr, 50))])
      writeFileSync(outputPath, 'out')
      return { outputPath }
    }
  }
  // 让第二个 converter 也慢，确保两任务同时在跑
  const slow2: Converter = {
    directions: [['png', 'jpg']],
    async convert(_i, _t, _p, outputPath) { writeFileSync(outputPath, 'out'); return { outputPath } }
  }
  const r = new ConverterRegistry()
  r.register(slow); r.register(slow2)  // lookup 取最后注册——为确定性，下面用两个 queue
  // 改用单 queue + 单 converter，但控制并发：见下
})
```

> 上面多 converter 会让 lookup 不确定。**改用更可靠的写法**：单 fake converter，queue 并发=2，两个同源任务，fake converter 内部用 gate 让两次 convert 重叠，验证两次 outputPath 不同。重写为：

```ts
it('并发同源同 outDir 不互相覆盖（TOCTOU 预留）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'convbox-toctou-'))
  const src = join(dir, 'a.png'); writeFileSync(src, 'x')
  const seen: string[] = []
  let release!: () => void
  const gate = new Promise<void>(r => (release = r))
  const conv: Converter = {
    directions: [['png', 'jpg']],
    async convert(_i, _t, _p, outputPath) {
      seen.push(outputPath)
      await gate                       // 两任务都在此挂起 → 并发窗口
      writeFileSync(outputPath, 'out')
      return { outputPath }
    }
  }
  const reg = new ConverterRegistry(); reg.register(conv)
  const q = new TaskQueue(reg, { concurrency: 2, outDir: dir })
  const id1 = q.add(src, 'png', [{ targetExt: 'jpg' }])
  const id2 = q.add(src, 'png', [{ targetExt: 'jpg' }])
  // 等两任务都进入 convert（seen 长度=2）
  await new Promise<void>(r => setTimeout(r, 30))
  expect(seen.length).toBe(2)
  release()
  await q.idle()
  expect(seen[0]).not.toBe(seen[1])              // 路径不同
  expect(seen.sort()).toEqual([join(dir, 'a.jpg'), join(dir, 'a_1.jpg')])
  expect(existsSync(join(dir, 'a.jpg'))).toBe(true)
  expect(existsSync(join(dir, 'a_1.jpg'))).toBe(true)
})
```

- [ ] **Step 6: Run RED**

Run: `npx vitest run tests/core/task-queue.test.ts -t TOCTOU`
Expected: FAIL（两任务拿到同一路径 a.jpg，后写覆盖；seen 两项相同）。

- [ ] **Step 7: Implement queue 预留**

改 `src/core/task-queue.ts`：
1. 类字段加 `private reserved = new Set<string>()`（靠近 canceled 声明）。
2. `run()` 内 try 开头加 `const myReserved: string[] = []`；把 `computeOutputPath(...)` 调用改为带 `isReserved: (p) => this.reserved.has(p)`，紧跟 `this.reserved.add(outputPath); myReserved.push(outputPath)`（在 await convert 之前的同步块内）。
3. finally 内加 `for (const p of myReserved) this.reserved.delete(p)`（在 `this.running--` 前）。

具体：现有
```ts
        const outputPath = computeOutputPath(task.inputPath, spec.targetExt, { outDir: this.outDir, overwrite: this.overwrite })
```
改为：
```ts
        const outputPath = computeOutputPath(task.inputPath, spec.targetExt, { outDir: this.outDir, overwrite: this.overwrite, isReserved: (p) => this.reserved.has(p) })
        this.reserved.add(outputPath)
        myReserved.push(outputPath)
```
并在 `try {` 之后第一行加 `const myReserved: string[] = []`，`finally {` 内首行加释放循环。

- [ ] **Step 8: Run GREEN + 全量 + typecheck**

Run: `npx vitest run tests/core/task-queue.test.ts && npm test && npm run typecheck`
Expected: PASS。

- [ ] **Step 9: Commit**

```bash
git add src/core/output-naming.ts src/core/task-queue.ts tests/core/output-naming.test.ts tests/core/task-queue.test.ts
git commit -m "fix(queue): 同名输出 TOCTOU——computeOutputPath isReserved + queue 进程内路径预留/释放"
```

---

### Task 2: Bug④ 进度刷屏 — 增量节流

**Files:**
- Modify: `src/core/task-queue.ts`（run() 的 onProgress 包装）
- Modify: `tests/core/task-queue.test.ts`

- [ ] **Step 1: Write failing test**

在 `tests/core/task-queue.test.ts` 追加：

```ts
it('进度事件节流：100 次 fraction 只 emit 少量，最终 done 始终发', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'convbox-throttle-'))
  const src = join(dir, 'a.png'); writeFileSync(src, 'x')
  const conv: Converter = {
    directions: [['png', 'jpg']],
    async convert(_i, _t, _p, outputPath, onProgress) {
      for (let i = 0; i <= 100; i++) onProgress?.(i / 100)  // 101 次回调
      writeFileSync(outputPath, 'out')
      return { outputPath }
    }
  }
  const reg = new ConverterRegistry(); reg.register(conv)
  const q = new TaskQueue(reg, { outDir: dir })
  const events: ProgressEvent[] = []
  q.on(e => events.push(e))
  q.add(src, 'png', [{ targetExt: 'jpg' }])
  await q.idle()
  const running = events.filter(e => e.status === 'running')
  expect(running.length).toBeLessThan(60)   // 远小于 101
  expect(events.some(e => e.status === 'done' && e.progress === 100)).toBe(true)
})
```
（按既有 import 补 `ProgressEvent` 类型——该文件已 import。）

- [ ] **Step 2: Run RED**

Run: `npx vitest run tests/core/task-queue.test.ts -t 节流`
Expected: FAIL（未节流，running 事件 ≈ 101）。

- [ ] **Step 3: Implement 节流**

改 `src/core/task-queue.ts` 的 `run()`：在 try 开头加 `let lastEmitted = -Infinity`；onProgress 回调改为：

```ts
          (fraction) => {
            const p = Math.min(99, Math.round(baseProgress + fraction * span))
            if (p - lastEmitted >= 2) {
              lastEmitted = p
              task.progress = p
              this.emit({ taskId: task.id, status: 'running', progress: p, outputs: [...task.outputs] })
            }
          }
```
（`baseProgress`/`span` 既有；只在 `p - lastEmitted >= 2` 时更新 task.progress 并 emit。其余 emit——running 起、target 边界、done/failed/canceled——不动。）

- [ ] **Step 4: Run GREEN + 全量 + typecheck**

Run: `npx vitest run tests/core/task-queue.test.ts && npm test && npm run typecheck`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add src/core/task-queue.ts tests/core/task-queue.test.ts
git commit -m "perf(queue): 进度事件增量节流(Δ≥2%)，消除 ffmpeg 每行 progress 洪流"
```

---

### Task 3: Bug① 取消不杀进程 — Converter AbortSignal

**Files:**
- Modify: `src/core/types.ts`（Converter.convert +signal）
- Modify: `src/core/task-queue.ts`（controllers Map + cancel/clearAll abort）
- Modify: `src/core/converters/audio-video-converter.ts`、`doc-converter.ts`、`subtitle-converter.ts`（监听 signal→kill）
- Modify: `tests/core/audio-video-converter.test.ts`、`tests/core/task-queue.test.ts`

**Interfaces:**
- Produces: `Converter.convert(..., signal?: AbortSignal)`。image/ico/chained 不改（5 参仍满足接口）。

- [ ] **Step 1: Write failing test — converter 级**

在 `tests/core/audio-video-converter.test.ts` 追加：

```ts
  it('AbortSignal 杀死进行中的 ffmpeg（10s 转换提前取消，≤3s settle）', async () => {
    const src = join(tmp, 'long.mp4')
    spawnSync(engines.ffmpeg, ['-y', '-f', 'lavfi', '-i', 'testsrc=duration=10:size=160x120:rate=10', src])
    const controller = new AbortController()
    const out = join(tmp, 'long.mkv')
    const t0 = performance.now()
    const p = new AudioVideoConverter(engines).convert(src, 'mkv', undefined, out, undefined, controller.signal)
    setTimeout(() => controller.abort(), 500)
    await expect(p).rejects.toThrow()
    expect(performance.now() - t0).toBeLessThan(3000)  // 远小于 10s，证明进程被杀
  })
```

- [ ] **Step 2: Run RED**

Run: `npx vitest run tests/core/audio-video-converter.test.ts -t AbortSignal`
Expected: FAIL（未接 signal，转换跑满 10s，超时/elapsed≥3s）。

- [ ] **Step 3: Update types.ts**

改 `src/core/types.ts` 的 `Converter.convert` 签名，末尾加：

```ts
  convert(
    inputPath: string,
    targetExt: string,
    params: ConversionParams | undefined,
    outputPath: string,
    onProgress?: (fraction: number) => void,
    signal?: AbortSignal
  ): Promise<ConversionResult>
```

- [ ] **Step 4: Implement audio-video-converter 监听**

`src/core/converters/audio-video-converter.ts` 的 `convert` 签名加 `signal?: AbortSignal`，Promise 内 spawn 后加 kill 监听：

```ts
  async convert(
    inputPath: string,
    targetExt: string,
    params: VideoParams | AudioParams | undefined,
    outputPath: string,
    onProgress?: (fraction: number) => void,
    signal?: AbortSignal
  ): Promise<ConversionResult> {
    ...
    return new Promise<ConversionResult>((resolve, reject) => {
      const p = spawn(this.engines.ffmpeg, args)
      // 取消即杀进程（Bug①）；进程退出后摘除监听避免泄漏
      const onAbort = () => p.kill()
      if (signal) {
        if (signal.aborted) onAbort()
        else {
          signal.addEventListener('abort', onAbort, { once: true })
          p.once('close', () => signal.removeEventListener('abort', onAbort))
        }
      }
      let stderr = ''
      ...（其余 stdout/stderr/close 逻辑不变）
    })
  }
```

- [ ] **Step 5: 同样改 doc-converter.ts 与 subtitle-converter.ts**

两者都是 `spawn`，加同样的 `signal?: AbortSignal` 参 + `onAbort` kill 监听块（spawn 后、stderr 监听前）。

- [ ] **Step 6: Run GREEN — converter 级**

Run: `npx vitest run tests/core/audio-video-converter.test.ts`
Expected: PASS（含新 AbortSignal 用例 + 既有）。

- [ ] **Step 7: Write failing test — queue 级 cancel**

在 `tests/core/task-queue.test.ts` 追加：

```ts
it('cancel 进行中的长任务真正杀死进程（≤3s 转 canceled）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'convbox-cancel-'))
  // 10s testsrc 源
  spawnSync(engines.ffmpeg, ['-y', '-f', 'lavfi', '-i', 'testsrc=duration=10:size=160x120:rate=10', join(dir, 'long.mp4')])
  const reg = new ConverterRegistry(); reg.register(new AudioVideoConverter(engines))
  const q = new TaskQueue(reg, { outDir: dir })
  const id = q.add(join(dir, 'long.mp4'), 'mp4', [{ targetExt: 'mkv' }])
  await new Promise<void>(r => setTimeout(r, 500))  // 让它 running
  expect(q.get(id)!.status).toBe('running')
  const t0 = performance.now()
  q.cancel(id)
  await q.idle()
  expect(performance.now() - t0).toBeLessThan(3000)
  expect(q.get(id)!.status).toBe('canceled')
})
```
（补 import：`AudioVideoConverter` from `../../src/core/converters/audio-video-converter`、`spawnSync`、`engines=locateEngines(ROOT)`——按该文件既有 fixtures 处理。）

- [ ] **Step 8: Run RED**

Run: `npx vitest run tests/core/task-queue.test.ts -t 杀死`
Expected: FAIL（cancel 未 abort，任务跑满 10s，elapsed≥3s）。

- [ ] **Step 9: Implement queue AbortController**

改 `src/core/task-queue.ts`：
1. 字段加 `private controllers = new Map<string, AbortController>()`。
2. `run()`：`task.status='running'` 后加：
```ts
    const controller = new AbortController()
    this.controllers.set(task.id, controller)
```
3. `convert(...)` 调用末尾传 `controller.signal`（onProgress 回调之后）。
4. `finally` 内加 `this.controllers.delete(task.id)`。
5. `cancel(id)` 开头加 `this.controllers.get(id)?.abort()`。
6. `clearAll()` 循环内对 running 任务加 `this.controllers.get(id)?.abort()`。

- [ ] **Step 10: Run GREEN + 全量 + typecheck**

Run: `npm test && npm run typecheck`
Expected: PASS。

- [ ] **Step 11: Commit**

```bash
git add src/core/types.ts src/core/task-queue.ts src/core/converters/audio-video-converter.ts src/core/converters/doc-converter.ts src/core/converters/subtitle-converter.ts tests/core/audio-video-converter.test.ts tests/core/task-queue.test.ts
git commit -m "fix(queue): 取消真正杀死底层进程——Converter.convert +AbortSignal，queue AbortController 映射，spawn converter 监听 kill"
```

---

## Self-Review

**Spec coverage**：Bug②(Task1) / Bug④(Task2) / Bug①(Task3) 各一任务；Bug③已在 spec 注明已修（非目标）。✓
**Placeholder**：无 TBD；每步含完整代码与命令。Task1 Step5 的初版 fake-converter 写法标注为"不可靠"并给了重写版——实现时用重写版。
**Type consistency**：`Converter.convert` 第 6 参 `signal?: AbortSignal` 在 types/converter/queue/测试间一致；image/ico/chained 5 参实现满足接口（TS 省略尾部可选参合法）。`NamingOptions.isReserved` 签名在 output-naming/queue 一致。`lastEmitted`/`myReserved`/`controllers` 均为 run() 内/类内局部，无跨任务命名冲突。
**风险**：①取消被 kill 的进程退出码非 0→convert reject→queue catch 见 canceled 集→标 canceled（已验逻辑链，测试覆盖）。②节流后 task.progress 在两次 emit 间略滞后，但 target 边界 + done emit 保持准确，UI 体验更平滑。③AbortController 仅 queue 内存，不持久化（符合非目标）。
