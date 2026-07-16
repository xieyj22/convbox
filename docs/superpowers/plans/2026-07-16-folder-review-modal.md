# 文件夹审阅弹窗 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 选/拖文件夹后弹出审阅清单，逐个勾选是否转换并为每个文件单选目标格式（修当前混合类型文件夹只按首文件类型处理的缺陷）。

**Architecture:** 新增纯逻辑 `listEntries`/`classifyPaths`（main 侧 fs 枚举，单测）→ 经新 IPC `dialog:listFiles`/`dialog:classifyPaths` 暴露 → 渲染端 `FolderReviewModal.vue` 展示逐行勾选 + 按类型批量 + 可选递归；`pickFolder` 改回路径，枚举交给弹窗。弹窗用每域默认参数，拖入文件维持现有快流程。

**Tech Stack:** Electron 31 + electron-vite 2 + Vue 3 + TS + pinia + vitest（node env）+ Playwright `_electron`（e2e）

## Global Constraints

- 栈：Electron 31 / electron-vite 2 / Vue 3 / TS / pinia / vitest / @playwright/test；包管理 npm，registry 走 npmmirror。
- 所有用户可见文案、错误信息为**中文**。
- 引擎在 `vendor/`（gitignored）；测试用 `locateEngines(ROOT)` 定位，ROOT 为项目根。
- 源文件保留，只产出新文件（本特性不涉及输出命名，沿用现有）。
- 单测：`npx vitest run`（node env，排除 e2e）。e2e：`npx vitest run --config vitest.e2e.config.ts`，用 vitest 的 test/expect + 程序式 `_electron`（从 `'playwright'` 导入），路径用 `import.meta.url`+`fileURLToPath`。
- typecheck：`npm run typecheck`（vue-tsc）。每个任务结束必须 typecheck 干净 + 单测全绿。
- 频繁提交；分支 `feat/mvp`。提交信息用 conventional commits 中文。

---

## File Structure

| 文件 | 职责 | 动作 |
|---|---|---|
| `src/shared/api.ts` | 跨进程类型 + IPC 接口契约 | 改：加 `FileEntry`、`listFiles`、`classifyPaths`；`pickFolder` 返回路径 |
| `src/main/list-entries.ts` | fs 枚举纯逻辑（flat/递归、文件分类） | 新建 |
| `src/main/ipc.ts` | IPC handler 注册 | 改：加 listFiles/classifyPaths handler；pickFolder 返回路径 |
| `src/preload/index.ts` | contextBridge 暴露 | 改：加 listFiles/classifyPaths；pickFolder 返回路径 |
| `src/renderer/src/defaults.ts` | `domainOf(ext)` + `defaultParams(ext)` 纯函数 | 新建 |
| `src/renderer/src/stores/tasks.ts` | pinia store | 改：加 `addReviewed(items)` |
| `src/renderer/src/components/FolderReviewModal.vue` | 审阅弹窗 | 新建 |
| `src/renderer/src/components/DropZone.vue` | 拖拽/选择入口 | 改：emit `paths-ready({files,folders})` |
| `src/renderer/src/App.vue` | 装配 | 改：挂弹窗 + 文件夹队列 |
| `tests/main/list-entries.test.ts` | listEntries/classifyPaths 单测 | 新建 |
| `tests/renderer/defaults.test.ts` | domainOf/defaultParams 单测 | 新建 |
| `tests/e2e/folder-list.spec.ts` | listFiles/classifyPaths 经真实 preload 的 e2e | 新建 |

---

## Task 1: core `listEntries` + `classifyPaths`

**Files:**
- Create: `src/main/list-entries.ts`
- Modify: `src/shared/api.ts`（加 `FileEntry` 类型）
- Test: `tests/main/list-entries.test.ts`

**Interfaces:**
- Produces: `FileEntry`（`{path:string; name:string; size:number; ext:string}`），`listEntries(folder:string, recursive:boolean): FileEntry[]`，`classifyPaths(paths:string[]): {files:string[]; folders:string[]}`。后续 Task 2 的 IPC handler 与 Task 6 e2e 依赖这些签名。

- [ ] **Step 1: 加 FileEntry 类型**

Modify `src/shared/api.ts`，在文件顶部（`import` 之后、`ConvboxApi` 之前）加：

```ts
export interface FileEntry {
  path: string
  name: string
  size: number
  ext: string
}
```

- [ ] **Step 2: 写失败测试**

Create `tests/main/list-entries.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listEntries, classifyPaths } from '../../src/main/list-entries'

function setup(): string {
  const root = mkdtempSync(join(tmpdir(), 'convbox-list-'))
  writeFileSync(join(root, 'a.PNG'), Buffer.from([1, 2, 3]))
  writeFileSync(join(root, 'b.txt'), 'hi')
  mkdirSync(join(root, 'sub'))
  writeFileSync(join(root, 'sub', 'c.jpg'), 'x')
  return root
}

describe('listEntries', () => {
  it('flat: 顶层文件，派生小写 ext，含 size', () => {
    const entries = listEntries(setup(), false).sort((a, b) => a.name.localeCompare(b.name))
    expect(entries.map((e) => e.name)).toEqual(['a.PNG', 'b.txt'])
    expect(entries[0].ext).toBe('png')
    expect(entries[0].size).toBe(3)
    expect(entries.every((e) => e.path.includes('sub') === false)).toBe(true)
  })

  it('recursive: 含子目录文件', () => {
    const names = listEntries(setup(), true).map((e) => e.name).sort()
    expect(names).toEqual(['a.PNG', 'b.txt', 'c.jpg'])
  })
})

describe('classifyPaths', () => {
  it('拆分文件与文件夹', () => {
    const root = setup()
    const r = classifyPaths([join(root, 'a.PNG'), join(root, 'sub'), join(root, 'b.txt')])
    expect(r.files.sort()).toEqual([join(root, 'a.PNG'), join(root, 'b.txt')])
    expect(r.folders).toEqual([join(root, 'sub')])
  })
})
```

- [ ] **Step 3: 跑测试确认失败**

Run: `npx vitest run tests/main/list-entries.test.ts`
Expected: FAIL（`listEntries is not a function` / 模块不存在）

- [ ] **Step 4: 实现**

Create `src/main/list-entries.ts`:

```ts
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { FileEntry } from '../shared/api'

function extOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

/** 枚举 folder 下的文件。recursive=false 只读顶层；目录与不可读条目跳过。 */
export function listEntries(folder: string, recursive: boolean): FileEntry[] {
  const out: FileEntry[] = []
  const walk = (dir: string): void => {
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch {
      return
    }
    for (const name of names) {
      const fp = join(dir, name)
      let st
      try {
        st = statSync(fp)
      } catch {
        continue
      }
      if (st.isDirectory()) {
        if (recursive) walk(fp)
      } else if (st.isFile()) {
        out.push({ path: fp, name, size: st.size, ext: extOf(name) })
      }
    }
  }
  walk(folder)
  return out
}

/** 把路径列表拆成文件 vs 文件夹（供拖入分类）。stat 失败的归为文件。 */
export function classifyPaths(paths: string[]): { files: string[]; folders: string[] } {
  const files: string[] = []
  const folders: string[] = []
  for (const p of paths) {
    try {
      if (statSync(p).isDirectory()) folders.push(p)
      else files.push(p)
    } catch {
      files.push(p)
    }
  }
  return { files, folders }
}
```

- [ ] **Step 5: 跑测试确认通过**

Run: `npx vitest run tests/main/list-entries.test.ts`
Expected: PASS（5 用例）

- [ ] **Step 6: typecheck + 全量单测**

Run: `npm run typecheck && npx vitest run`
Expected: typecheck 干净；全部单测通过（含原有 40 + 新 5）

- [ ] **Step 7: 提交**

```bash
git add src/main/list-entries.ts src/shared/api.ts tests/main/list-entries.test.ts
git commit -m "feat(core): listEntries/classifyPaths 文件夹枚举纯逻辑 + FileEntry 类型"
```

---

## Task 2: IPC + preload + 共享 api 接线（仅新增，pickFolder 不动）

**Files:**
- Modify: `src/shared/api.ts`（ConvboxApi 加 `listFiles`/`classifyPaths`）
- Modify: `src/main/ipc.ts`（加 handler）
- Modify: `src/preload/index.ts`（接线）

**Interfaces:**
- Consumes: Task 1 的 `listEntries`、`classifyPaths`、`FileEntry`。
- Produces: `ConvboxApi.listFiles(folder:string, recursive:boolean): Promise<FileEntry[]>`、`ConvboxApi.classifyPaths(paths:string[]): Promise<{files:string[]; folders:string[]}>`。Task 4/5 依赖。

- [ ] **Step 1: 扩 ConvboxApi 接口**

Modify `src/shared/api.ts`，在 `ConvboxApi` 内（`pickFolder` 那行附近）加两行：

```ts
  listFiles(folder: string, recursive: boolean): Promise<FileEntry[]>
  classifyPaths(paths: string[]): Promise<{ files: string[]; folders: string[] }>
```

- [ ] **Step 2: 加 main IPC handler**

Modify `src/main/ipc.ts`：顶部 import 加 `listEntries, classifyPaths`：

```ts
import { listEntries, classifyPaths } from './list-entries'
```

在 `registerIpc` 内（`dialog:pickFolder` handler 之前）加：

```ts
  ipcMain.handle('dialog:listFiles', (_e, folder: string, recursive: boolean) =>
    listEntries(folder, recursive))
  ipcMain.handle('dialog:classifyPaths', (_e, paths: string[]) => classifyPaths(paths))
```

- [ ] **Step 3: preload 接线**

Modify `src/preload/index.ts`，在 `pickFolder` 行之后加：

```ts
  listFiles: (folder, recursive) => ipcRenderer.invoke('dialog:listFiles', folder, recursive),
  classifyPaths: (paths) => ipcRenderer.invoke('dialog:classifyPaths', paths),
```

- [ ] **Step 4: typecheck**

Run: `npm run typecheck`
Expected: 干净（接口、preload、main 三处签名一致）

- [ ] **Step 5: 提交**

```bash
git add src/shared/api.ts src/main/ipc.ts src/preload/index.ts
git commit -m "feat(ipc): listFiles/classifyPaths handler + preload 暴露（pickFolder 暂不动）"
```

---

## Task 3: 渲染端 `defaults.ts`（domainOf + defaultParams）

**Files:**
- Create: `src/renderer/src/defaults.ts`
- Test: `tests/renderer/defaults.test.ts`

**Interfaces:**
- Produces: `Domain = 'image'|'video'|'audio'|'doc'|null`，`domainOf(ext:string): Domain`，`defaultParams(ext:string): ConversionParams | undefined`。Task 4 的 store.addReviewed 依赖 `defaultParams`。

- [ ] **Step 1: 写失败测试**

Create `tests/renderer/defaults.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { domainOf, defaultParams } from '../../src/renderer/src/defaults'

describe('domainOf', () => {
  it('识别四域 + null', () => {
    expect(domainOf('jpg')).toBe('image')
    expect(domainOf('.PNG')).toBe('image')
    expect(domainOf('mp4')).toBe('video')
    expect(domainOf('wav')).toBe('audio')
    expect(domainOf('md')).toBe('doc')
    expect(domainOf('exe')).toBeNull()
  })
})

describe('defaultParams', () => {
  it('image 给 quality', () => {
    expect(defaultParams('jpg')).toEqual({ quality: 80 })
  })
  it('video 给 crf/preset/audioBitrate', () => {
    expect(defaultParams('mp4')).toEqual({ crf: 23, preset: 'medium', audioBitrate: '128k' })
  })
  it('audio 给 bitrate', () => {
    expect(defaultParams('wav')).toEqual({ bitrate: '192k' })
  })
  it('doc/未知 → undefined', () => {
    expect(defaultParams('md')).toBeUndefined()
    expect(defaultParams('exe')).toBeUndefined()
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/renderer/defaults.test.ts`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现**

Create `src/renderer/src/defaults.ts`:

```ts
import type { ConversionParams } from '../../core/types'

const IMAGE = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff', 'bmp']
const VIDEO = ['mp4', 'mkv', 'mov', 'avi', 'ts', 'flv', 'webm']
const AUDIO = ['mp3', 'wav', 'm4a', 'flac', 'ogg', 'opus', 'aac']
const DOC = ['md', 'html', 'docx', 'epub', 'rtf', 'txt', 'latex']

export type Domain = 'image' | 'video' | 'audio' | 'doc' | null

export function domainOf(ext: string): Domain {
  const e = ext.replace(/^\./, '').toLowerCase()
  if (IMAGE.includes(e)) return 'image'
  if (VIDEO.includes(e)) return 'video'
  if (AUDIO.includes(e)) return 'audio'
  if (DOC.includes(e)) return 'doc'
  return null
}

/** 弹窗添加文件的每域默认参数（高级参数仍走 ParamPanel 单类型流）。 */
export function defaultParams(ext: string): ConversionParams | undefined {
  switch (domainOf(ext)) {
    case 'image':
      return { quality: 80 }
    case 'video':
      return { crf: 23, preset: 'medium', audioBitrate: '128k' }
    case 'audio':
      return { bitrate: '192k' }
    default:
      return undefined
  }
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/renderer/defaults.test.ts`
Expected: PASS

- [ ] **Step 5: typecheck + 全量单测**

Run: `npm run typecheck && npx vitest run`
Expected: 干净 + 全绿

- [ ] **Step 6: 提交**

```bash
git add src/renderer/src/defaults.ts tests/renderer/defaults.test.ts
git commit -m "feat(renderer): domainOf/defaultParams 纯函数 + 测试"
```

---

## Task 4: `FolderReviewModal.vue` + store `addReviewed`

**Files:**
- Create: `src/renderer/src/components/FolderReviewModal.vue`
- Modify: `src/renderer/src/stores/tasks.ts`（加 `addReviewed`）

**Interfaces:**
- Consumes: Task 2 的 `api.listFiles`/`api.supportedTargets`，`recommendTarget`（已存在），Task 3 的 `defaultParams`。
- Produces: 组件 props `{ folder: string }`，emit `review-done(items: {path:string; ext:string; targetExt:string}[] | null)`（null=取消）。store `addReviewed(items: {path;ext;targetExt}[]): Promise<void>`。Task 5 依赖。

- [ ] **Step 1: store 加 addReviewed**

Modify `src/renderer/src/stores/tasks.ts`：顶部 import 加 `defaultParams`：

```ts
import { defaultParams } from '../defaults'
```

在 `addFiles` 函数之后加：

```ts
  async function addReviewed(items: { path: string; ext: string; targetExt: string }[]): Promise<void> {
    for (const it of items) {
      await api.addTask(it.path, it.ext, [{ targetExt: it.targetExt, params: defaultParams(it.ext) }])
    }
    tasks.value = await api.snapshot()
  }
```

并在 store 返回对象里加 `addReviewed,`（紧跟 `addFiles,` 之后）。

- [ ] **Step 2: 写弹窗组件**

Create `src/renderer/src/components/FolderReviewModal.vue`:

```vue
<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { api } from '../ipc'
import { recommendTarget } from '../recommend'
import type { FileEntry } from '../../../shared/api'

const props = defineProps<{ folder: string }>()
const emit = defineEmits<{
  (e: 'review-done', items: { path: string; ext: string; targetExt: string }[] | null): void
}>()

const recursive = ref(false)
const loading = ref(false)
const entries = ref<FileEntry[]>([])
const supported = ref<Record<string, string[]>>({}) // ext -> 支持的目标
const target = ref<Record<string, string>>({})      // path -> 选中的目标
const checked = ref<Set<string>>(new Set())

const basname = computed(() => {
  const seg = props.folder.split(/[\\/]/)
  return seg[seg.length - 1] || props.folder
})

const supportedEntries = computed(() => entries.value.filter((e) => (supported.value[e.ext] ?? []).length > 0))
const unsupportedEntries = computed(() => entries.value.filter((e) => (supported.value[e.ext] ?? []).length === 0))
const checkedCount = computed(() => supportedEntries.value.filter((e) => checked.value.has(e.path)).length)

// 按源类型分组（供批量条），只含有支持目标的 ext
const groups = computed(() => {
  const m = new Map<string, number>()
  for (const e of supportedEntries.value) m.set(e.ext, (m.get(e.ext) ?? 0) + 1)
  return Array.from(m, ([ext, count]) => ({ ext, count }))
})
const bulkTarget = ref<Record<string, string>>({}) // ext -> 批量选中的目标

async function load(): Promise<void> {
  loading.value = true
  try {
    const list = await api.listFiles(props.folder, recursive.value)
    // 缓存每种 ext 的支持目标
    for (const e of list) {
      if (!supported.value[e.ext]) {
        supported.value = { ...supported.value, [e.ext]: await api.supportedTargets(e.ext) }
      }
    }
    const prevChecked = new Set(checked.value)
    const prevTarget = { ...target.value }
    const firstLoad = Object.keys(prevTarget).length === 0
    entries.value = list
    // 按 path 恢复：首次加载默认全选；切递归时保留原勾选与目标
    const nextChecked = new Set<string>()
    const nextTarget: Record<string, string> = {}
    for (const e of list) {
      const sup = supported.value[e.ext] ?? []
      if (sup.length === 0) continue
      nextTarget[e.path] = prevTarget[e.path] ?? recommendTarget(e.ext, sup) ?? sup[0]
      if (firstLoad || prevChecked.has(e.path)) nextChecked.add(e.path)
    }
    checked.value = nextChecked
    target.value = nextTarget
    // 批量条默认值：保留已选，否则跟随各组首个推荐
    const nextBulk: Record<string, string> = {}
    for (const g of groups.value) {
      const sup = supported.value[g.ext] ?? []
      nextBulk[g.ext] = bulkTarget.value[g.ext] ?? recommendTarget(g.ext, sup) ?? sup[0]
    }
    bulkTarget.value = nextBulk
  } finally {
    loading.value = false
  }
}

watch(() => [props.folder, recursive.value], load, { immediate: true })

function toggle(path: string): void {
  const s = new Set(checked.value)
  s.has(path) ? s.delete(path) : s.add(path)
  checked.value = s
}
function selectAll(): void {
  checked.value = new Set(supportedEntries.value.map((e) => e.path))
}
function selectNone(): void {
  checked.value = new Set()
}
function bulkApply(ext: string): void {
  const t = bulkTarget.value[ext]
  if (!t) return
  const next = { ...target.value }
  for (const e of supportedEntries.value) {
    if (e.ext === ext && checked.value.has(e.path)) next[e.path] = t
  }
  target.value = next
}
function submit(): void {
  const items = supportedEntries.value
    .filter((e) => checked.value.has(e.path))
    .map((e) => ({ path: e.path, ext: e.ext, targetExt: target.value[e.path] }))
  emit('review-done', items)
}
function cancel(): void {
  emit('review-done', null)
}
</script>

<template>
  <div class="overlay" @click.self="cancel">
    <div class="modal" role="dialog" :aria-label="`审阅 ${basname}`">
      <header>
        <h2>审阅 {{ basname }}</h2>
        <label class="rec"><input type="checkbox" v-model="recursive" /> 包含子目录</label>
      </header>

      <div class="toolbar">
        <button @click="selectAll">全选</button>
        <button @click="selectNone">全不选</button>
        <span class="count">已选 {{ checkedCount }} / 可转 {{ supportedEntries.length }}</span>
      </div>

      <div class="list" v-if="!loading">
        <div class="row" v-for="e in supportedEntries" :key="e.path">
          <input type="checkbox" :checked="checked.has(e.path)" @change="toggle(e.path)" />
          <span class="name" :title="e.path">{{ e.name }}</span>
          <span class="size">{{ e.size < 1024 ? e.size + 'B' : (e.size / 1024).toFixed(0) + 'KB' }}</span>
          <select v-model="target[e.path]">
            <option v-for="t in supported[e.ext]" :key="t" :value="t">{{ t }}</option>
          </select>
        </div>
        <div class="row unsupported" v-for="e in unsupportedEntries" :key="e.path">
          <input type="checkbox" disabled />
          <span class="name" :title="e.path">{{ e.name }}</span>
          <span class="badge">不支持</span>
        </div>
        <p v-if="!entries.length" class="empty">无支持的文件</p>
      </div>
      <div class="loading" v-else>读取中…</div>

      <div class="bulk" v-if="groups.length">
        <span class="bulk-label">按类型批量：</span>
        <span class="bulk-item" v-for="g in groups" :key="g.ext">
          所有 {{ g.ext }}({{ g.count }}) →
          <select v-model="bulkTarget[g.ext]">
            <option v-for="t in supported[g.ext]" :key="t" :value="t">{{ t }}</option>
          </select>
          <button @click="bulkApply(g.ext)">应用</button>
        </span>
      </div>

      <footer>
        <button class="cancel" @click="cancel">取消</button>
        <button class="primary" :disabled="!checkedCount" @click="submit">
          添加 {{ checkedCount }} 项到队列
        </button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  background: rgba(31, 39, 51, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 50;
}
.modal {
  background: #fff;
  border-radius: 12px;
  width: min(720px, 92vw);
  max-height: 84vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.25);
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.85rem 1rem;
  border-bottom: 1px solid #eee;
}
header h2 { font-size: 1rem; margin: 0; }
.rec { font-size: 0.82rem; color: #5b6675; }
.toolbar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  border-bottom: 1px solid #f2f2f2;
}
.toolbar button { font-size: 0.8rem; padding: 0.2rem 0.5rem; }
.count { margin-left: auto; font-size: 0.78rem; color: #97a1ae; }
.list { flex: 1; overflow: auto; padding: 0.25rem 0; }
.row {
  display: grid;
  grid-template-columns: auto 1fr auto 110px;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 1rem;
  font-size: 0.85rem;
}
.row:hover { background: #f7f9fc; }
.row .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row .size { font-size: 0.72rem; color: #97a1ae; }
.row.unsupported { color: #b6bdc7; }
.row.unsupported .badge { font-size: 0.7rem; }
.empty { text-align: center; color: #97a1ae; padding: 2rem; }
.loading { flex: 1; display: flex; align-items: center; justify-content: center; color: #97a1ae; }
.bulk {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  padding: 0.5rem 1rem;
  border-top: 1px solid #f2f2f2;
  font-size: 0.78rem;
  background: #fafbfc;
}
.bulk-label { color: #5b6675; }
.bulk-item { display: inline-flex; align-items: center; gap: 0.25rem; }
.bulk-item select { font-size: 0.78rem; }
.bulk-item button { font-size: 0.72rem; padding: 0.1rem 0.4rem; }
footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  border-top: 1px solid #eee;
}
footer button { padding: 0.45rem 1rem; border-radius: 8px; cursor: pointer; }
.cancel { background: #f4f6f9; border: 1px solid #e1e6ec; }
.primary { background: #2f6fed; color: #fff; border: none; }
.primary:disabled { background: #aab7d6; cursor: not-allowed; }
</style>
```

- [ ] **Step 3: typecheck**

Run: `npm run typecheck`
Expected: 干净

- [ ] **Step 4: 提交（组件尚未挂载，但可编译；Task 5 接线）**

```bash
git add src/renderer/src/components/FolderReviewModal.vue src/renderer/src/stores/tasks.ts
git commit -m "feat(renderer): FolderReviewModal 组件 + store.addReviewed（尚未挂载）"
```

---

## Task 5: pickFolder 改路径 + DropZone 重写 + App 装配（功能贯通）

**Files:**
- Modify: `src/shared/api.ts`（`pickFolder: () => Promise<string | null>`）
- Modify: `src/main/ipc.ts`（pickFolder handler 返回路径）
- Modify: `src/preload/index.ts`（pickFolder 返回类型）
- Modify: `src/renderer/src/components/DropZone.vue`（emit `paths-ready`）
- Modify: `src/renderer/src/App.vue`（挂弹窗 + 文件夹队列）

**Interfaces:**
- Consumes: Task 2 的 `classifyPaths`、Task 4 的 `FolderReviewModal` + `addReviewed`。
- Produces: 完整可用功能。`DropZone` emit `(e:'paths-ready', p:{files:{path,ext}[], folders:string[]})`；`pickFolder(): Promise<string|null>`。

- [ ] **Step 1: pickFolder 签名改路径（三处同步，保持 typecheck 一致）**

`src/shared/api.ts`：把 `pickFiles(): Promise<string[]>` 下面那行
```ts
  pickFolder(): Promise<string[]>
```
改为
```ts
  pickFolder(): Promise<string | null>
```

`src/main/ipc.ts`：把整个 `dialog:pickFolder` handler
```ts
  ipcMain.handle('dialog:pickFolder', async () => {
    const win = getMainWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: '选择文件夹',
      properties: ['openDirectory']
    })
    if (res.canceled) return []
    const out: string[] = []
    for (const p of res.filePaths) {
      try {
        for (const name of readdirSync(p)) {
          const fp = join(p, name)
          if (statSync(fp).isFile()) out.push(fp)
        }
      } catch {
        /* skip unreadable */
      }
    }
    return out
  })
```
替换为
```ts
  ipcMain.handle('dialog:pickFolder', async () => {
    const win = getMainWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: '选择文件夹',
      properties: ['openDirectory']
    })
    return res.canceled ? null : res.filePaths[0]
  })
```

并删除 `src/main/ipc.ts` 顶部不再使用的 import（`readdirSync`, `statSync`, `join`）：
```ts
import { statSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
```
改为（这两个只被原 pickFolder 用到，删除）—— 确认无其它引用后删除整行。

`src/preload/index.ts`：`pickFolder` 行无需改实现（透传），仅类型跟随接口。

- [ ] **Step 2: DropZone 重写为 paths-ready**

Replace `src/renderer/src/components/DropZone.vue` `<script setup>` 与 `<template>` 整体为：

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { api } from '../ipc'

const emit = defineEmits<{
  (e: 'paths-ready', payload: { files: { path: string; ext: string }[]; folders: string[] }): void
}>()

const dragging = ref(false)
const showChoice = ref(false)

function extOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}
function basename(p: string): string {
  const seg = p.split(/[\\/]/)
  return seg[seg.length - 1] || p
}

// 过滤出有支持目标的文件，连同文件夹一起发出
async function emitPaths(rawFiles: { path: string; ext: string }[], folders: string[]): Promise<void> {
  const ok: { path: string; ext: string }[] = []
  for (const f of rawFiles) {
    if ((await api.supportedTargets(f.ext)).length > 0) ok.push(f)
  }
  if (ok.length || folders.length) emit('paths-ready', { files: ok, folders })
}

async function onDrop(ev: DragEvent): Promise<void> {
  ev.preventDefault()
  dragging.value = false
  const paths: string[] = []
  for (const f of ev.dataTransfer?.files ?? []) {
    const path = (f as unknown as { path: string }).path
    if (path) paths.push(path)
  }
  if (!paths.length) return
  const { files, folders } = await api.classifyPaths(paths)
  await emitPaths(files.map((p) => ({ path: p, ext: extOf(basename(p)) })), folders)
}

function onClick(): void { showChoice.value = true }
async function pickFiles(): Promise<void> {
  showChoice.value = false
  const paths = await api.pickFiles()
  await emitPaths(paths.map((p) => ({ path: p, ext: extOf(basename(p)) })), [])
}
async function pickFolder(): Promise<void> {
  showChoice.value = false
  const folder = await api.pickFolder()
  if (folder) await emitPaths([], [folder])
}
function onDragOver(ev: DragEvent): void { ev.preventDefault(); dragging.value = true }
function onDragLeave(): void { dragging.value = false }
</script>

<template>
  <div class="wrap">
    <div
      class="dropzone"
      :class="{ active: dragging }"
      @drop="onDrop"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @click="onClick"
    >
      <div class="hint">＋ 拖入 或 点击选择</div>
      <div class="sub">支持：图片 · 视频 · 音频 · 文档（见左侧"支持格式"）</div>
    </div>

    <div v-if="showChoice" class="overlay" @click.self="showChoice = false">
      <div class="popover" role="dialog" aria-label="选择文件或文件夹">
        <button class="big" @click="pickFiles">📄 选择文件</button>
        <button class="big" @click="pickFolder">📁 选择文件夹</button>
        <button class="cancel" @click="showChoice = false">取消</button>
      </div>
    </div>
  </div>
</template>
```

`<style scoped>` 保持原样不动。

- [ ] **Step 3: App.vue 装配弹窗**

Modify `src/renderer/src/App.vue`：

`<script setup>` 改为（新增 import、paths-ready 处理、文件夹队列、modal 装配）：

```ts
import { ref, onMounted, onUnmounted, computed } from 'vue'
import DropZone from './components/DropZone.vue'
import TaskList from './components/TaskList.vue'
import OutputSettings from './components/OutputSettings.vue'
import FormatsPanel from './components/FormatsPanel.vue'
import ParamPanel from './components/ParamPanel.vue'
import FolderReviewModal from './components/FolderReviewModal.vue'
import { useTasksStore } from './stores/tasks'
import type { TargetSpec } from '../../core/types'

const store = useTasksStore()
const pending = ref<{ path: string; ext: string }[]>([])
const sourceExt = computed(() => pending.value[0]?.ext ?? null)

// 文件夹审阅：一次开一个，多余的排队
const reviewFolder = ref<string | null>(null)
const folderQueue = ref<string[]>([])

onMounted(() => store.init())
onUnmounted(() => store.dispose())

function onPathsReady(payload: { files: { path: string; ext: string }[]; folders: string[] }): void {
  if (payload.files.length) pending.value.push(...payload.files)
  if (payload.folders.length) {
    folderQueue.value.push(...payload.folders)
    if (!reviewFolder.value) openNextFolder()
  }
}
function openNextFolder(): void {
  reviewFolder.value = folderQueue.value.shift() ?? null
}
async function onReviewDone(items: { path: string; ext: string; targetExt: string }[] | null): Promise<void> {
  if (items && items.length) await store.addReviewed(items)
  openNextFolder()
}

function onApply(targets: TargetSpec[]): void {
  if (targets.length) {
    void store.addFiles(pending.value, targets)
    pending.value = []
  }
}

const summary = computed(() => {
  const c = store.tasks
  return (
    `${c.length} 任务 · ` +
    `${c.filter((t) => t.status === 'done').length} 完成 · ` +
    `${c.filter((t) => t.status === 'running').length} 进行 · ` +
    `${c.filter((t) => t.status === 'queued').length} 排队`
  )
})
```

`<template>` 中把 `<DropZone @files-dropped="onFiles" />` 改为 `<DropZone @paths-ready="onPathsReady" />`，并在 `<section class="right">` 内（`<TaskList />` 之后）加弹窗：

```html
      <section class="right">
        <DropZone @paths-ready="onPathsReady" />
        <TaskList />
        <FolderReviewModal
          v-if="reviewFolder"
          :folder="reviewFolder"
          @review-done="onReviewDone"
        />
      </section>
```

（删除原 `function onFiles(...)` 函数，已被 `onPathsReady` 取代。）

- [ ] **Step 4: typecheck + 全量单测**

Run: `npm run typecheck && npx vitest run`
Expected: 干净 + 全绿（原有 + Task1/3 新增）

- [ ] **Step 5: 手动验证（dev 启动）**

Run: `npm run dev`（后台），在窗口内：
1. 点拖拽区 → 选择文件夹 → 选一个含混合类型文件的目录 → 弹出审阅窗，列出文件、可转项默认勾选、每行有目标下拉、不支持项置灰。
2. 取消勾选某行、改某行目标、点"所有 jpg→webp 应用"批量改。
3. 勾选/取消"包含子目录"→ 列表刷新、已勾选同路径保留。
4. 点"添加 N 项到队列"→ 弹窗关、任务列表出现对应任务、开始转换。
5. 拖一个文件夹到窗口 → 同样弹审阅窗。
6. 拖几个文件到窗口 → 进 pending，走原 ParamPanel 流程（未回归）。

Expected: 全部符合预期；关窗口退出 dev。

- [ ] **Step 6: 提交**

```bash
git add src/shared/api.ts src/main/ipc.ts src/preload/index.ts src/renderer/src/components/DropZone.vue src/renderer/src/App.vue
git commit -m "feat(ui): 文件夹审阅弹窗贯通（pickFolder→路径、DropZone→paths-ready、App 装配）"
```

---

## Task 6: e2e 验证 listFiles / classifyPaths 经真实 preload

**Files:**
- Create: `tests/e2e/folder-list.spec.ts`

**Interfaces:**
- Consumes: Task 2 的 `window.convbox.listFiles` / `classifyPaths`（经真实 main 进程）。

**说明：** 原生文件夹对话框无法用 Playwright 脚本化，且现有 e2e（`smoke.spec.ts`）也是直接调 `window.convbox` 越过 UI。故本 e2e 验证新 IPC 在真实 electron 里的端到端正确性（弹窗 UI 的逻辑由 Task1/3 单测 + Task5 手动覆盖）。

- [ ] **Step 1: 写 e2e**

Create `tests/e2e/folder-list.spec.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { _electron as electron } from 'playwright'
import type { ElectronApplication, Page } from 'playwright'
import { fileURLToPath } from 'node:url'
import { join, dirname } from 'node:path'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'

const MAIN = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'out', 'main', 'index.js')

interface FileEntry { name: string }

describe('folder list IPC (real electron)', () => {
  let app: ElectronApplication
  let page: Page
  let folder: string

  beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), 'convbox-e2e-'))
    writeFileSync(join(folder, 'a.png'), 'x')
    writeFileSync(join(folder, 'b.md'), 'y')
    mkdirSync(join(folder, 'sub'))
    writeFileSync(join(folder, 'sub', 'c.jpg'), 'z')
    app = await electron.launch({ args: [MAIN] })
    page = await app.firstWindow()
  })
  afterAll(async () => { await app.close() })

  it('listFiles flat 与 recursive', async () => {
    const flat = await page.evaluate<(f: string) => Promise<FileEntry[]>>(
      (f) => (window as any).convbox.listFiles(f, false), folder)
    const rec = await page.evaluate<(f: string) => Promise<FileEntry[]>>(
      (f) => (window as any).convbox.listFiles(f, true), folder)
    expect(flat.map((e) => e.name).sort()).toEqual(['a.png', 'b.md'])
    expect(rec.map((e) => e.name).sort()).toEqual(['a.png', 'b.md', 'c.jpg'])
  })

  it('classifyPaths 拆分文件/文件夹', async () => {
    const r = await page.evaluate<(p: string[]) => Promise<{ files: string[]; folders: string[] }>>(
      (p) => (window as any).convbox.classifyPaths(p),
      [join(folder, 'a.png'), join(folder, 'sub')])
    expect(r.files).toEqual([join(folder, 'a.png')])
    expect(r.folders).toEqual([join(folder, 'sub')])
  })
})
```

- [ ] **Step 2: 跑 e2e**

Run: `npx vitest run --config vitest.e2e.config.ts tests/e2e/folder-list.spec.ts`
Expected: PASS（2 用例）

- [ ] **Step 3: 提交**

```bash
git add tests/e2e/folder-list.spec.ts
git commit -m "test(e2e): listFiles/classifyPaths 经真实 electron preload 端到端验证"
```

---

## Self-Review（写计划后自检）

- **Spec 覆盖**：弹窗形态(Task4/5)、逐行勾选(Task4)、单选目标(Task4)、按类型批量(Task4)、包含子目录开关(Task4)、pickFolder→路径(Task5)、classifyPaths 拖文件夹(Task5)、混合文件+文件夹拖入→文件夹队列(Task5)、默认参数(Task3 defaultParams→Task4 addReviewed)、不支持项置灰(Task4)、空目录提示(Task4)、按 path 恢复勾选(Task4 load())。全覆盖。
- **占位符**：Task6 Step1 内已标注删除两行误入占位；无其它 TODO/TBD。
- **类型一致**：`FileEntry`、`listEntries`、`classifyPaths`、`listFiles`、`domainOf`、`defaultParams`、`addReviewed`、`review-done`、`paths-ready` 跨任务命名/签名一致；`pickFolder` 签名三处同步。
- **绿色提交**：Task1-3 纯新增；Task2 不动 pickFolder；Task4 组件未挂载但可编译；Task5 一次性贯通签名+UI；无中间 typecheck 红。
