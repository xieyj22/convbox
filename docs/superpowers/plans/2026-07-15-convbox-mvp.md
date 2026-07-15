# ConvBox MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a working desktop app that batch-converts images (drag → convert → output), with the four-layer architecture and TaskQueue in place so audio/video/docs just plug into the same seams in v1.

**Architecture:** Electron main process wraps a pure-Node Conversion Core (no Electron import) that GUI and a future CLI both call. The core has a ConverterRegistry (routes `src→tgt`), a TaskQueue (concurrency + failure isolation + progress events), and domain Converters. MVP ships one converter: ImageConverter (sharp). Renderer is Vue3.

**Tech Stack:** Electron 31, electron-vite 2, Vue 3, TypeScript 5, sharp 0.33, pinia 2, vitest 2, @playwright/test (electron).

## Global Constraints

- **Platform:** Windows + macOS. MVP runs in `dev`; installable packaging is deferred to v2.
- **Core is pure Node:** `src/core/**` MUST NOT import `electron`. GUI (main) and a future CLI both consume it.
- **Source files are never deleted.** Output naming: source basename + target ext; on conflict append `_1`, `_2`, …; overwrite is opt-in.
- **Concurrency** default = `max(1, CPU − 1)`, runtime-settable.
- **Engines are not in git.** `vendor/` and `resources/engines/` are gitignored. sharp comes from npm.
- **Chinese UI copy.** Errors surfaced to the user are friendly Chinese, never raw stderr.
- **MVP scope = architecture + image conversion (sharp) + GUI core + TaskQueue + tests.** No audio/video/office (v1), no packaging/CLI (v2).
- **TDD:** every task writes the failing test first, runs it red, implements, runs it green, commits.

## File Structure

```
convbox/
├── package.json
├── tsconfig.json / tsconfig.node.json / tsconfig.web.json
├── electron.vite.config.ts
├── vitest.config.ts
├── .gitignore
├── src/
│   ├── core/                      # pure Node, no electron
│   │   ├── types.ts               # shared core types
│   │   ├── output-naming.ts       # non-colliding output path
│   │   ├── converter-registry.ts  # (src,tgt) -> converter
│   │   ├── task-queue.ts          # concurrency + isolation + progress + Task type
│   │   ├── converters/image-converter.ts
│   │   └── index.ts               # facade: createEngine()
│   ├── shared/api.ts              # IPC API type (incl. by both processes)
│   ├── main/                      # Electron main
│   │   ├── index.ts               # window + lifecycle
│   │   ├── ipc.ts                 # ipcMain handlers
│   │   └── task-service.ts        # wraps core for main process
│   ├── preload/index.ts           # contextBridge -> window.convbox
│   └── renderer/                  # Vue3 GUI
│       ├── index.html
│       └── src/
│           ├── main.ts
│           ├── App.vue
│           ├── styles.css
│           ├── ipc.ts
│           ├── recommend.ts       # recommend target ext (pure)
│           ├── stores/tasks.ts
│           └── components/{DropZone,TaskList,TaskRow,OutputSettings,ParamPanel}.vue
└── tests/
    ├── core/{sanity,output-naming,converter-registry,image-converter,task-queue,integration}.test.ts
    ├── main/task-service.test.ts
    ├── renderer/recommend.test.ts
    └── e2e/smoke.spec.ts
```

---

## Task 1: Project scaffold + tooling

**Files:**
- Create: `package.json`, `tsconfig.json`, `tsconfig.node.json`, `tsconfig.web.json`, `electron.vite.config.ts`, `vitest.config.ts`, `.gitignore`, `tests/core/sanity.test.ts`
- Create: `src/main/index.ts`, `src/preload/index.ts`, `src/renderer/index.html`, `src/renderer/src/main.ts`, `src/renderer/src/App.vue` (minimal placeholders to let `dev` boot; real logic in later tasks)

**Interfaces:**
- Produces: a booting electron-vite app (`npm run dev` opens a window titled ConvBox) and a working vitest (`npm test` runs).

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "convbox",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "electron-vite dev",
    "build": "electron-vite build",
    "preview": "electron-vite preview",
    "test": "vitest run",
    "test:e2e": "vitest run --config vitest.e2e.config.ts",
    "typecheck": "tsc --noEmit -p tsconfig.node.json && vue-tsc --noEmit -p tsconfig.web.json"
  },
  "dependencies": {
    "pinia": "^2.1.7",
    "sharp": "^0.33.4"
  },
  "devDependencies": {
    "@playwright/test": "^1.45.0",
    "@vitejs/plugin-vue": "^5.0.5",
    "electron": "^31.0.0",
    "electron-vite": "^2.3.0",
    "typescript": "^5.5.0",
    "vite": "^5.3.0",
    "vitest": "^2.0.0",
    "vue": "^3.4.0",
    "vue-tsc": "^2.0.0"
  }
}
```

- [ ] **Step 2: Create `.gitignore`**

```
node_modules/
dist/
out/
release/
vendor/
resources/engines/
*.log
.DS_Store
```

- [ ] **Step 3: Create tsconfigs**

`tsconfig.json`:
```json
{
  "files": [],
  "references": [
    { "path": "./tsconfig.node.json" },
    { "path": "./tsconfig.web.json" }
  ]
}
```

`tsconfig.node.json`:
```json
{
  "compilerOptions": {
    "composite": true,
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "target": "ES2022",
    "lib": ["ES2022"],
    "types": ["node"],
    "strict": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "outDir": "out"
  },
  "include": ["src/main/**/*", "src/preload/**/*", "src/core/**/*", "src/shared/**/*", "electron.vite.config.ts", "vitest.config.ts"]
}
```

`tsconfig.web.json`:
```json
{
  "compilerOptions": {
    "composite": true,
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": [],
    "strict": true,
    "skipLibCheck": true,
    "jsx": "preserve",
    "useDefineForClassFields": true,
    "outDir": "out"
  },
  "include": ["src/renderer/**/*", "src/shared/**/*", "src/core/types.ts"]
}
```

- [ ] **Step 4: Create `electron.vite.config.ts`**

```ts
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  main: { plugins: [externalizeDepsPlugin()] },
  preload: { plugins: [externalizeDepsPlugin()] },
  renderer: { plugins: [vue()] }
})
```

- [ ] **Step 5: Create `vitest.config.ts`** (unit tests, node env, excludes e2e)

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/e2e/**'],
    environment: 'node'
  }
})
```

- [ ] **Step 6: Create minimal main / preload / renderer so `dev` boots**

`src/main/index.ts`:
```ts
import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    title: 'ConvBox',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
```

> Note: electron-vite v2 outputs preload to `out/preload/index.mjs` under `"type": "module"`. If a future electron-vite version changes the extension, adjust this path.

`src/preload/index.ts`:
```ts
import { contextBridge } from 'electron'
// Real API is added in Task 7; placeholder keeps the app booting.
contextBridge.exposeInMainWorld('convbox', { ready: true })
```

`src/renderer/index.html`:
```html
<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ConvBox</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

`src/renderer/src/main.ts`:
```ts
import { createApp } from 'vue'
import App from './App.vue'
createApp(App).mount('#app')
```

`src/renderer/src/App.vue`:
```vue
<script setup lang="ts"></script>
<template>
  <div class="placeholder">ConvBox 启动中…</div>
</template>
<style scoped>
.placeholder { padding: 2rem; font-family: system-ui, sans-serif; }
</style>
```

- [ ] **Step 7: Create sanity test `tests/core/sanity.test.ts`**

```ts
import { describe, it, expect } from 'vitest'

describe('sanity', () => {
  it('vitest runs', () => {
    expect(1 + 1).toBe(2)
  })
})
```

- [ ] **Step 8: Install deps and verify**

Run: `npm install`
Then: `npm test`
Expected: 1 test passes (`sanity > vitest runs`).

- [ ] **Step 9: Manual boot smoke**

Run: `npm run dev`
Expected: a desktop window titled **ConvBox** opens showing "ConvBox 启动中…". Close it.

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "chore: scaffold electron-vite + vue3 + vitest project"
```

---

## Task 2: Output naming (pure logic)

**Files:**
- Create: `src/core/output-naming.ts`
- Test: `tests/core/output-naming.test.ts`

**Interfaces:**
- Produces: `computeOutputPath(inputPath: string, targetExt: string, options?: NamingOptions): string` where `NamingOptions = { outDir?: string; overwrite?: boolean }`.

- [ ] **Step 1: Write failing test `tests/core/output-naming.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { computeOutputPath } from '../../src/core/output-naming'

describe('computeOutputPath', () => {
  it('uses source dir + target ext when no conflict', () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-'))
    expect(computeOutputPath(join(dir, 'photo.bmp'), 'png')).toBe(join(dir, 'photo.png'))
  })

  it('appends _1 on name conflict', () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-'))
    writeFileSync(join(dir, 'photo.png'), 'x')
    expect(computeOutputPath(join(dir, 'photo.bmp'), 'png')).toBe(join(dir, 'photo_1.png'))
  })

  it('increments until a free name is found', () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-'))
    writeFileSync(join(dir, 'photo.png'), 'x')
    writeFileSync(join(dir, 'photo_1.png'), 'x')
    expect(computeOutputPath(join(dir, 'photo.bmp'), 'png')).toBe(join(dir, 'photo_2.png'))
  })

  it('overwrites when overwrite option is set', () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-'))
    writeFileSync(join(dir, 'photo.png'), 'x')
    expect(computeOutputPath(join(dir, 'photo.bmp'), 'png', { overwrite: true })).toBe(join(dir, 'photo.png'))
  })

  it('respects explicit outDir', () => {
    const src = mkdtempSync(join(tmpdir(), 'convbox-src-'))
    const out = mkdtempSync(join(tmpdir(), 'convbox-out-'))
    expect(computeOutputPath(join(src, 'a.bmp'), 'png', { outDir: out })).toBe(join(out, 'a.png'))
  })

  it('lowercases and strips leading dot from target ext', () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-'))
    expect(computeOutputPath(join(dir, 'photo.bmp'), 'PNG')).toBe(join(dir, 'photo.png'))
    expect(computeOutputPath(join(dir, 'photo.bmp'), '.PNG')).toBe(join(dir, 'photo.png'))
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- output-naming`
Expected: FAIL — module `../../src/core/output-naming` not found.

- [ ] **Step 3: Implement `src/core/output-naming.ts`**

```ts
import { extname, basename, join, dirname } from 'node:path'
import { existsSync } from 'node:fs'

export interface NamingOptions {
  /** target directory; if undefined, use the source file's directory */
  outDir?: string
  /** if true, overwrite existing target; otherwise append _1, _2, … */
  overwrite?: boolean
}

export function computeOutputPath(
  inputPath: string,
  targetExt: string,
  options: NamingOptions = {}
): string {
  const dir = options.outDir ?? dirname(inputPath)
  const base = basename(inputPath, extname(inputPath))
  const ext = '.' + targetExt.replace(/^\./, '').toLowerCase()

  const direct = join(dir, `${base}${ext}`)
  if (options.overwrite || !existsSync(direct)) return direct

  let i = 1
  for (;;) {
    const candidate = join(dir, `${base}_${i}${ext}`)
    if (!existsSync(candidate)) return candidate
    i++
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- output-naming`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/core/output-naming.ts tests/core/output-naming.test.ts
git commit -m "feat(core): non-colliding output path naming"
```

---

## Task 3: Core types + ConverterRegistry

**Files:**
- Create: `src/core/types.ts`, `src/core/converter-registry.ts`
- Test: `tests/core/converter-registry.test.ts`

**Interfaces:**
- Produces: `Converter` interface (`{ directions; convert(input, targetExt, params, outputPath) }`), `ImageParams` (`{ quality?; scale? }`), `TargetSpec` (`{ targetExt; params? }`), `ConversionResult` (`{ outputPath }`), `TaskStatus`, and `ConverterRegistry` with `register(c)`, `lookup(src,tgt)`, `directions()`, `targetsFrom(src)`.

- [ ] **Step 1: Create `src/core/types.ts`**

```ts
export type TaskStatus = 'queued' | 'running' | 'done' | 'failed' | 'canceled'

export interface ImageParams {
  quality?: number  // 1-100 for jpeg/webp/avif
  scale?: number    // resize factor e.g. 0.5
}

export interface TargetSpec {
  targetExt: string
  params?: ImageParams
}

export interface ConversionResult {
  outputPath: string
}

export interface Converter {
  readonly directions: ReadonlyArray<readonly [string, string]>
  convert(
    inputPath: string,
    targetExt: string,
    params: ImageParams | undefined,
    outputPath: string
  ): Promise<ConversionResult>
}

export interface ProgressEvent {
  taskId: string
  status: TaskStatus
  progress: number  // 0-100
  outputs: string[]
  error?: string
}
```

- [ ] **Step 2: Write failing test `tests/core/converter-registry.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { ConverterRegistry } from '../../src/core/converter-registry'
import type { Converter } from '../../src/core/types'

function fakeConverter(dirs: Array<[string, string]>): Converter {
  return {
    directions: dirs,
    async convert(_i, _t, _p, outputPath) {
      return { outputPath }
    }
  }
}

describe('ConverterRegistry', () => {
  it('registers and looks up by (src, tgt)', () => {
    const r = new ConverterRegistry()
    r.register(fakeConverter([['bmp', 'png'], ['png', 'webp']]))
    expect(r.lookup('bmp', 'png')).toBeDefined()
    expect(r.lookup('png', 'webp')).toBeDefined()
    expect(r.lookup('bmp', 'webp')).toBeUndefined()
  })

  it('normalizes dots and case', () => {
    const r = new ConverterRegistry()
    r.register(fakeConverter([['jpg', 'png']]))
    expect(r.lookup('.JPG', '.PNG')).toBeDefined()
    expect(r.lookup('JPG', 'PNG')).toBeDefined()
  })

  it('lists all directions', () => {
    const r = new ConverterRegistry()
    r.register(fakeConverter([['bmp', 'png'], ['png', 'webp']]))
    expect(r.directions().sort()).toEqual([['bmp', 'png'], ['png', 'webp']].sort())
  })

  it('lists reachable targets from a source', () => {
    const r = new ConverterRegistry()
    r.register(fakeConverter([['png', 'webp'], ['png', 'avif'], ['bmp', 'png']]))
    expect(r.targetsFrom('png').sort()).toEqual(['avif', 'webp'])
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- converter-registry`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement `src/core/converter-registry.ts`**

```ts
import type { Converter } from './types'

export class ConverterRegistry {
  private map = new Map<string, Converter>()

  private key(src: string, tgt: string): string {
    const s = src.replace(/^\./, '').toLowerCase()
    const t = tgt.replace(/^\./, '').toLowerCase()
    return `${s}->${t}`
  }

  register(converter: Converter): void {
    for (const [src, tgt] of converter.directions) {
      this.map.set(this.key(src, tgt), converter)
    }
  }

  lookup(srcExt: string, tgtExt: string): Converter | undefined {
    return this.map.get(this.key(srcExt, tgtExt))
  }

  directions(): Array<[string, string]> {
    return Array.from(this.map.keys()).map(k => {
      const [s, t] = k.split('->')
      return [s, t] as [string, string]
    })
  }

  targetsFrom(srcExt: string): string[] {
    const src = srcExt.replace(/^\./, '').toLowerCase()
    const out: string[] = []
    for (const k of this.map.keys()) {
      const [s, t] = k.split('->')
      if (s === src) out.push(t)
    }
    return out
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- converter-registry`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add src/core/types.ts src/core/converter-registry.ts tests/core/converter-registry.test.ts
git commit -m "feat(core): Converter interface + registry routing"
```

---

## Task 4: ImageConverter (sharp)

**Files:**
- Create: `src/core/converters/image-converter.ts`
- Test: `tests/core/image-converter.test.ts`

**Interfaces:**
- Consumes: `Converter`, `ImageParams`, `ConversionResult` from `src/core/types`.
- Produces: `new ImageConverter()` — a `Converter` whose `convert()` writes the output file via sharp and resolves `{ outputPath }`. Writes to: jpeg/png/webp/avif/gif/tiff. Reads: those plus bmp.

- [ ] **Step 1: Write failing test `tests/core/image-converter.test.ts`**

```ts
import { describe, it, expect, beforeAll } from 'vitest'
import sharp from 'sharp'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ImageConverter } from '../../src/core/converters/image-converter'

const tmp = mkdtempSync(join(tmpdir(), 'convbox-img-'))
let srcPng: string

beforeAll(async () => {
  srcPng = join(tmp, 'src.png')
  await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } })
    .png().toFile(srcPng)
})

describe('ImageConverter', () => {
  it('converts png -> webp', async () => {
    const out = join(tmp, 'out.webp')
    const res = await new ImageConverter().convert(srcPng, 'webp', undefined, out)
    expect(res.outputPath).toBe(out)
    expect(await sharp(out).metadata()).toMatchObject({ format: 'webp', width: 8 })
  })

  it('applies scale param', async () => {
    const out = join(tmp, 'half.png')
    await new ImageConverter().convert(srcPng, 'png', { scale: 0.5 }, out)
    expect(await sharp(out).metadata()).toMatchObject({ width: 4 })
  })

  it('applies quality param for jpeg', async () => {
    const out = join(tmp, 'q.jpg')
    await new ImageConverter().convert(srcPng, 'jpg', { quality: 10 }, out)
    expect(await sharp(out).metadata()).toMatchObject({ format: 'jpeg' })
  })

  it('declares bmp as a readable source but not a writable target', () => {
    const dirs = new ImageConverter().directions
    expect(dirs.some(([s]) => s === 'bmp')).toBe(true)
    expect(dirs.some(([, t]) => t === 'bmp')).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- image-converter`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/core/converters/image-converter.ts`**

```ts
import sharp from 'sharp'
import type { Converter, ConversionResult, ImageParams } from '../types'

const READABLE = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff', 'bmp']
const WRITABLE = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff']

function buildDirections(): Array<[string, string]> {
  const dirs: Array<[string, string]> = []
  for (const r of READABLE) for (const w of WRITABLE) if (r !== w) dirs.push([r, w])
  return dirs
}

export class ImageConverter implements Converter {
  readonly directions = buildDirections()

  async convert(
    inputPath: string,
    targetExt: string,
    params: ImageParams | undefined,
    outputPath: string
  ): Promise<ConversionResult> {
    const ext = targetExt.replace(/^\./, '').toLowerCase()
    let pipeline = sharp(inputPath)

    if (params?.scale && params.scale > 0 && params.scale !== 1) {
      const meta = await pipeline.metadata()
      if (meta.width) pipeline = pipeline.resize(Math.round(meta.width * params.scale))
    }

    const opts: { quality?: number } = {}
    if (params?.quality !== undefined) opts.quality = params.quality

    switch (ext) {
      case 'jpg':
      case 'jpeg': await pipeline.jpeg(opts).toFile(outputPath); break
      case 'png':  await pipeline.png().toFile(outputPath); break
      case 'webp': await pipeline.webp(opts).toFile(outputPath); break
      case 'avif': await pipeline.avif(opts).toFile(outputPath); break
      case 'gif':  await pipeline.gif().toFile(outputPath); break
      case 'tif':
      case 'tiff': await pipeline.tiff().toFile(outputPath); break
      default: throw new Error(`sharp 暂不支持输出 .${ext}`)
    }
    return { outputPath }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- image-converter`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/core/converters/image-converter.ts tests/core/image-converter.test.ts
git commit -m "feat(core): sharp-based image converter"
```

---

## Task 5: TaskQueue (concurrency, isolation, progress)

**Files:**
- Create: `src/core/task-queue.ts`
- Test: `tests/core/task-queue.test.ts`

**Interfaces:**
- Consumes: `ConverterRegistry` (from Task 3), `computeOutputPath` (Task 2), core types (Task 3).
- Produces: `Task` interface (`{ id; inputPath; sourceExt; targets; status; progress; outputs; error? }`), `QueueOptions` (`{ concurrency?; outDir?; overwrite? }`), and class `TaskQueue`:
  - `constructor(registry, options?)`
  - `on(listener: (e: ProgressEvent) => void): () => void`
  - `add(inputPath, sourceExt, targets: TargetSpec[]): string`
  - `get(id): Task | undefined` ; `all(): Task[]`
  - `pause()` ; `resume()` ; `cancel(id)` ; `retry(id)`
  - `setConcurrency(n)` ; `setOutDir(dir?: string)` ; `setOverwrite(v: boolean)`
  - `idle(): Promise<void>` — resolves when all tasks are terminal.

- [ ] **Step 1: Write failing test `tests/core/task-queue.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TaskQueue } from '../../src/core/task-queue'
import { ConverterRegistry } from '../../src/core/converter-registry'
import type { Converter, ProgressEvent } from '../../src/core/types'

function dir(): string {
  return mkdtempSync(join(tmpdir(), 'convbox-q-'))
}

describe('TaskQueue', () => {
  it('runs at most `concurrency` tasks at once', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    let active = 0
    let maxActive = 0
    r.register({
      directions: [['a', 'b']],
      async convert(_i, _t, _p, outputPath) {
        active++; maxActive = Math.max(maxActive, active)
        await new Promise(res => setTimeout(res, 30))
        active--; writeFileSync(outputPath, 'x')
        return { outputPath }
      }
    })
    const q = new TaskQueue(r, { concurrency: 2 })
    for (let i = 0; i < 5; i++) {
      writeFileSync(join(d, `f${i}.a`), 'x')
      q.add(join(d, `f${i}.a`), 'a', [{ targetExt: 'b' }])
    }
    await q.idle()
    expect(maxActive).toBeLessThanOrEqual(2)
    expect(maxActive).toBeGreaterThan(1)
  })

  it('isolates failures', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    r.register({
      directions: [['a', 'b']],
      async convert(_i, _t, _p, outputPath) {
        if (outputPath.includes('boom')) throw new Error('boom')
        writeFileSync(outputPath, 'x')
        return { outputPath }
      }
    })
    const q = new TaskQueue(r, { concurrency: 1 })
    q.add(join(d, 'ok1.a'), 'a', [{ targetExt: 'b' }])
    q.add(join(d, 'boom.a'), 'a', [{ targetExt: 'b' }])
    q.add(join(d, 'ok2.a'), 'a', [{ targetExt: 'b' }])
    await q.idle()
    expect(q.all().map(t => t.status)).toEqual(['done', 'failed', 'done'])
    expect(q.all()[1].error).toBe('boom')
  })

  it('emits running then done events', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    r.register({
      directions: [['a', 'b']],
      async convert(_i, _t, _p, outputPath) {
        writeFileSync(outputPath, 'x'); return { outputPath }
      }
    })
    const q = new TaskQueue(r, { concurrency: 1 })
    const ev: ProgressEvent[] = []
    q.on(e => ev.push(e))
    q.add(join(d, 'x.a'), 'a', [{ targetExt: 'b' }])
    await q.idle()
    const statuses = ev.map(e => e.status)
    expect(statuses).toContain('running')
    expect(statuses[statuses.length - 1]).toBe('done')
  })

  it('cancels a queued task before it runs', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    r.register({
      directions: [['a', 'b']],
      async convert(_i, _t, _p, outputPath) {
        await new Promise(res => setTimeout(res, 30))
        writeFileSync(outputPath, 'x'); return { outputPath }
      }
    })
    const q = new TaskQueue(r, { concurrency: 1 })
    const id1 = q.add(join(d, 'a.a'), 'a', [{ targetExt: 'b' }])
    const id2 = q.add(join(d, 'b.a'), 'a', [{ targetExt: 'b' }])
    q.cancel(id2)
    await q.idle()
    expect(q.get(id1)!.status).toBe('done')
    expect(q.get(id2)!.status).toBe('canceled')
  })

  it('retries a failed task', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    let shouldFail = true
    r.register({
      directions: [['a', 'b']],
      async convert(_i, _t, _p, outputPath) {
        if (shouldFail) { shouldFail = false; throw new Error('once') }
        writeFileSync(outputPath, 'x'); return { outputPath }
      }
    })
    const q = new TaskQueue(r, { concurrency: 1 })
    const id = q.add(join(d, 'r.a'), 'a', [{ targetExt: 'b' }])
    await q.idle()
    expect(q.get(id)!.status).toBe('failed')
    q.retry(id)
    await q.idle()
    expect(q.get(id)!.status).toBe('done')
  })

  it('honors a runtime concurrency change', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    let active = 0, maxActive = 0
    r.register({
      directions: [['a', 'b']],
      async convert(_i, _t, _p, outputPath) {
        active++; maxActive = Math.max(maxActive, active)
        await new Promise(res => setTimeout(res, 20))
        active--; writeFileSync(outputPath, 'x')
        return { outputPath }
      }
    })
    const q = new TaskQueue(r, { concurrency: 1 })
    q.setConcurrency(3)
    for (let i = 0; i < 6; i++) {
      writeFileSync(join(d, `f${i}.a`), 'x')
      q.add(join(d, `f${i}.a`), 'a', [{ targetExt: 'b' }])
    }
    await q.idle()
    expect(maxActive).toBeGreaterThanOrEqual(2)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- task-queue`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/core/task-queue.ts`**

```ts
import { randomUUID } from 'node:crypto'
import { cpus } from 'node:os'
import type { ProgressEvent, TargetSpec, TaskStatus } from './types'
import { computeOutputPath } from './output-naming'
import type { ConverterRegistry } from './converter-registry'

export interface Task {
  id: string
  inputPath: string
  sourceExt: string
  targets: TargetSpec[]
  status: TaskStatus
  progress: number
  outputs: string[]
  error?: string
}

export interface QueueOptions {
  concurrency?: number
  outDir?: string
  overwrite?: boolean
}

type Listener = (e: ProgressEvent) => void

export class TaskQueue {
  private tasks = new Map<string, Task>()
  private order: string[] = []
  private running = 0
  private concurrency: number
  private outDir?: string
  private overwrite: boolean
  private paused = false
  private canceled = new Set<string>()
  private listeners = new Set<Listener>()
  private drain: (() => void) | null = null

  constructor(private registry: ConverterRegistry, options: QueueOptions = {}) {
    this.concurrency = options.concurrency ?? Math.max(1, cpus().length - 1)
    this.outDir = options.outDir
    this.overwrite = options.overwrite ?? false
  }

  on(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  setConcurrency(n: number): void { this.concurrency = Math.max(1, n); this.pump() }
  setOutDir(dir?: string): void { this.outDir = dir }
  setOverwrite(v: boolean): void { this.overwrite = v }

  add(inputPath: string, sourceExt: string, targets: TargetSpec[]): string {
    const id = randomUUID()
    this.tasks.set(id, { id, inputPath, sourceExt, targets, status: 'queued', progress: 0, outputs: [] })
    this.order.push(id)
    queueMicrotask(() => this.pump())
    return id
  }

  get(id: string): Task | undefined { return this.tasks.get(id) }
  all(): Task[] { return this.order.map(id => this.tasks.get(id)!) }

  pause(): void { this.paused = true }
  resume(): void { this.paused = false; this.pump() }

  cancel(id: string): void {
    this.canceled.add(id)
    const t = this.tasks.get(id)
    if (t && t.status === 'queued') {
      t.status = 'canceled'
      this.emit({ taskId: id, status: 'canceled', progress: 0, outputs: [] })
      this.pump()
    }
  }

  retry(id: string): void {
    const t = this.tasks.get(id)
    if (!t) return
    t.status = 'queued'; t.progress = 0; t.outputs = []; t.error = undefined
    this.canceled.delete(id)
    this.pump()
  }

  async idle(): Promise<void> {
    if (this.allTerminal()) return
    return new Promise(resolve => { this.drain = resolve })
  }

  private allTerminal(): boolean {
    for (const t of this.tasks.values()) {
      if (t.status === 'queued' || t.status === 'running') return false
    }
    return true
  }

  private emit(e: ProgressEvent): void {
    for (const l of this.listeners) l(e)
  }

  private pump(): void {
    if (this.paused) return
    while (this.running < this.concurrency) {
      const nextId = this.order.find(id => this.tasks.get(id)!.status === 'queued')
      if (!nextId) break
      void this.run(this.tasks.get(nextId)!)
    }
    if (this.allTerminal() && this.drain) {
      const cb = this.drain; this.drain = null; cb()
    }
  }

  private async run(task: Task): Promise<void> {
    if (this.canceled.has(task.id)) {
      task.status = 'canceled'
      this.emit({ taskId: task.id, status: 'canceled', progress: 0, outputs: [] })
      this.pump(); return
    }
    task.status = 'running'; task.progress = 0
    this.running++
    this.emit({ taskId: task.id, status: 'running', progress: 0, outputs: [] })

    try {
      for (let i = 0; i < task.targets.length; i++) {
        if (this.canceled.has(task.id)) throw new Error('canceled')
        const spec = task.targets[i]
        const converter = this.registry.lookup(task.sourceExt, spec.targetExt)
        if (!converter) throw new Error(`不支持 ${task.sourceExt} → ${spec.targetExt} 的转换`)
        const outputPath = computeOutputPath(task.inputPath, spec.targetExt, { outDir: this.outDir, overwrite: this.overwrite })
        await converter.convert(task.inputPath, spec.targetExt, spec.params, outputPath)
        task.outputs.push(outputPath)
        this.emit({
          taskId: task.id, status: 'running',
          progress: Math.round(((i + 1) / task.targets.length) * 100),
          outputs: [...task.outputs]
        })
      }
      task.status = 'done'; task.progress = 100
      this.emit({ taskId: task.id, status: 'done', progress: 100, outputs: task.outputs })
    } catch (err) {
      if (this.canceled.has(task.id)) {
        task.status = 'canceled'
        this.emit({ taskId: task.id, status: 'canceled', progress: task.progress, outputs: task.outputs })
      } else {
        task.status = 'failed'
        task.error = err instanceof Error ? err.message : String(err)
        this.emit({ taskId: task.id, status: 'failed', progress: task.progress, outputs: task.outputs, error: task.error })
      }
    } finally {
      this.running--
      this.pump()
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- task-queue`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/core/task-queue.ts tests/core/task-queue.test.ts
git commit -m "feat(core): TaskQueue with concurrency, isolation, progress"
```

---

## Task 6: Core facade + integration test

**Files:**
- Create: `src/core/index.ts`
- Test: `tests/core/integration.test.ts`

**Interfaces:**
- Produces: `createEngine(options?: QueueOptions): { registry; queue }`, `createMvpRegistry()`, and re-exports public types/classes.

- [ ] **Step 1: Implement `src/core/index.ts`**

```ts
export { ConverterRegistry } from './converter-registry'
export { TaskQueue } from './task-queue'
export type { Task, QueueOptions } from './task-queue'
export { computeOutputPath } from './output-naming'
export { ImageConverter } from './converters/image-converter'
export type {
  Converter, ConversionResult, ImageParams, TargetSpec, TaskStatus, ProgressEvent
} from './types'

import { ConverterRegistry } from './converter-registry'
import { TaskQueue } from './task-queue'
import { ImageConverter } from './converters/image-converter'
import type { QueueOptions } from './task-queue'

export function createMvpRegistry(): ConverterRegistry {
  const r = new ConverterRegistry()
  r.register(new ImageConverter())
  return r
}

export function createEngine(options?: QueueOptions): { registry: ConverterRegistry; queue: TaskQueue } {
  const registry = createMvpRegistry()
  const queue = new TaskQueue(registry, options)
  return { registry, queue }
}
```

- [ ] **Step 2: Write failing test `tests/core/integration.test.ts`**

```ts
import { describe, it, expect, beforeAll } from 'vitest'
import sharp from 'sharp'
import { createEngine } from '../../src/core'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('core integration (image)', () => {
  let src: string
  let outDir: string

  beforeAll(async () => {
    outDir = mkdtempSync(join(tmpdir(), 'convbox-int-'))
    src = join(outDir, 'in.png')
    await sharp({ create: { width: 16, height: 16, channels: 3, background: 'blue' } }).png().toFile(src)
  })

  it('converts png -> webp + avif end to end', async () => {
    const { queue } = createEngine({ outDir })
    queue.add(src, 'png', [{ targetExt: 'webp' }, { targetExt: 'avif' }])
    await queue.idle()
    const t = queue.all()[0]
    expect(t.status).toBe('done')
    expect(t.outputs).toHaveLength(2)
    expect(await sharp(t.outputs[0]).metadata()).toMatchObject({ format: 'webp' })
    expect(await sharp(t.outputs[1]).metadata()).toMatchObject({ format: 'avif' })
  })
})
```

- [ ] **Step 3: Run test to verify it passes**

Run: `npm test -- integration`
Expected: PASS (integration test wires registry + queue + naming with the real ImageConverter).

- [ ] **Step 4: Commit**

```bash
git add src/core/index.ts tests/core/integration.test.ts
git commit -m "feat(core): engine facade + image integration test"
```

---

## Task 7: Electron main + preload + IPC

**Files:**
- Create: `src/shared/api.ts`, `src/main/task-service.ts`, `src/main/ipc.ts`
- Modify: `src/main/index.ts` (register IPC), `src/preload/index.ts` (real API)

**Interfaces:**
- Consumes: `createEngine`, `ConverterRegistry`, `TaskQueue`, core types (Task 6).
- Produces: a `ConvboxApi` exposed on `window.convbox` via preload. Methods (all async): `supportedTargets(srcExt)`, `addTask(inputPath, sourceExt, targets)`, `snapshot()`, `cancel(id)`, `retry(id)`, `pause()`, `resume()`, `setConcurrency(n)`, `setOutDir(dir?)`, `setOverwrite(v)`, `chooseDirectory()`, `onProgress(cb)`.

- [ ] **Step 1: Create `src/shared/api.ts`** (IPC contract, seen by both processes)

```ts
import type { Task, ProgressEvent, TargetSpec } from '../core'

export interface ConvboxApi {
  supportedTargets(srcExt: string): Promise<string[]>
  addTask(inputPath: string, sourceExt: string, targets: TargetSpec[]): Promise<string>
  snapshot(): Promise<Task[]>
  cancel(id: string): Promise<void>
  retry(id: string): Promise<void>
  pause(): Promise<void>
  resume(): Promise<void>
  setConcurrency(n: number): Promise<void>
  setOutDir(dir?: string): Promise<void>
  setOverwrite(v: boolean): Promise<void>
  chooseDirectory(): Promise<string | null>
  onProgress(cb: (e: ProgressEvent) => void): () => void
}

declare global {
  interface Window { convbox: ConvboxApi }
}
```

- [ ] **Step 2: Create `src/main/task-service.ts`** (thin wrapper over core; no electron import so it is unit-testable)

```ts
import { createEngine } from '../core'
import type { Task, ProgressEvent, TargetSpec } from '../core'

const { registry, queue } = createEngine()

export function supportedTargets(srcExt: string): string[] {
  return registry.targetsFrom(srcExt)
}

export function addTask(inputPath: string, sourceExt: string, targets: TargetSpec[]): string {
  return queue.add(inputPath, sourceExt, targets)
}

export function snapshot(): Task[] { return queue.all() }
export function cancel(id: string): void { queue.cancel(id) }
export function retry(id: string): void { queue.retry(id) }
export function pause(): void { queue.pause() }
export function resume(): void { queue.resume() }
export function setConcurrency(n: number): void { queue.setConcurrency(n) }
export function setOutDir(dir?: string): void { queue.setOutDir(dir) }
export function setOverwrite(v: boolean): void { queue.setOverwrite(v) }

export function onProgress(cb: (e: ProgressEvent) => void): void {
  queue.on(cb)
}
```

- [ ] **Step 3: Create `src/main/ipc.ts`**

```ts
import { ipcMain, dialog, BrowserWindow } from 'electron'
import * as svc from './task-service'
import type { TargetSpec } from '../core'

export function registerIpc(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle('conv:supportedTargets', (_e, srcExt: string) => svc.supportedTargets(srcExt))
  ipcMain.handle('conv:addTask', (_e, inputPath: string, sourceExt: string, targets: TargetSpec[]) =>
    svc.addTask(inputPath, sourceExt, targets))
  ipcMain.handle('conv:snapshot', () => svc.snapshot())
  ipcMain.handle('conv:cancel', (_e, id: string) => svc.cancel(id))
  ipcMain.handle('conv:retry', (_e, id: string) => svc.retry(id))
  ipcMain.handle('conv:pause', () => svc.pause())
  ipcMain.handle('conv:resume', () => svc.resume())
  ipcMain.handle('conv:setConcurrency', (_e, n: number) => svc.setConcurrency(n))
  ipcMain.handle('conv:setOutDir', (_e, dir?: string) => svc.setOutDir(dir))
  ipcMain.handle('conv:setOverwrite', (_e, v: boolean) => svc.setOverwrite(v))

  ipcMain.handle('dialog:chooseDirectory', async () => {
    const win = getMainWindow()
    const res = await dialog.showOpenDialog(win!, { properties: ['openDirectory'] })
    return res.canceled ? null : res.filePaths[0]
  })

  svc.onProgress(e => getMainWindow()?.webContents.send('conv:progress', e))
}
```

- [ ] **Step 4: Modify `src/main/index.ts`** — register IPC on ready. Replace the `app.whenReady().then(...)` block with:

```ts
import { registerIpc } from './ipc'

// ... (createWindow unchanged) ...

let mainWindow: BrowserWindow | null = null

app.whenReady().then(() => {
  registerIpc(() => mainWindow)
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})
```

(Keep the `createWindow` function and `window-all-closed` handler from Task 1 as-is; only add the `registerIpc` import and call, and ensure `createWindow` assigns `mainWindow`.)

- [ ] **Step 5: Replace `src/preload/index.ts`** with the real API

```ts
import { contextBridge, ipcRenderer } from 'electron'
import type { ConvboxApi } from '../shared/api'

const api: ConvboxApi = {
  supportedTargets: (srcExt) => ipcRenderer.invoke('conv:supportedTargets', srcExt),
  addTask: (inputPath, sourceExt, targets) => ipcRenderer.invoke('conv:addTask', inputPath, sourceExt, targets),
  snapshot: () => ipcRenderer.invoke('conv:snapshot'),
  cancel: (id) => ipcRenderer.invoke('conv:cancel', id),
  retry: (id) => ipcRenderer.invoke('conv:retry', id),
  pause: () => ipcRenderer.invoke('conv:pause'),
  resume: () => ipcRenderer.invoke('conv:resume'),
  setConcurrency: (n) => ipcRenderer.invoke('conv:setConcurrency', n),
  setOutDir: (dir) => ipcRenderer.invoke('conv:setOutDir', dir),
  setOverwrite: (v) => ipcRenderer.invoke('conv:setOverwrite', v),
  chooseDirectory: () => ipcRenderer.invoke('dialog:chooseDirectory'),
  onProgress: (cb) => {
    const handler = (_e: unknown, p: import('../core').ProgressEvent): void => cb(p)
    ipcRenderer.on('conv:progress', handler)
    return () => ipcRenderer.removeListener('conv:progress', handler)
  }
}

contextBridge.exposeInMainWorld('convbox', api)
```

- [ ] **Step 6: Write test `tests/main/task-service.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import * as svc from '../../src/main/task-service'

describe('task-service', () => {
  it('lists image targets for png', () => {
    const t = svc.supportedTargets('png')
    expect(t).toContain('webp')
    expect(t).toContain('avif')
  })

  it('addTask then snapshot reflects the task', () => {
    const id = svc.addTask('C:/tmp/x.png', 'png', [{ targetExt: 'webp' }])
    expect(svc.snapshot().some(t => t.id === id)).toBe(true)
  })
})
```

- [ ] **Step 7: Run tests**

Run: `npm test`
Expected: all core + main tests PASS (ipc/main index are exercised by the manual boot smoke below).

- [ ] **Step 8: Manual boot smoke**

Run: `npm run dev`
Expected: window opens, no console errors about missing preload/handlers. Close it.

- [ ] **Step 9: Commit**

```bash
git add src/shared/api.ts src/main/task-service.ts src/main/ipc.ts src/main/index.ts src/preload/index.ts tests/main/task-service.test.ts
git commit -m "feat(main): task-service + IPC bridge + preload API"
```

---

## Task 8: Renderer recommend-target helper (pure)

**Files:**
- Create: `src/renderer/src/recommend.ts`
- Test: `tests/renderer/recommend.test.ts`

**Interfaces:**
- Produces: `recommendTarget(srcExt: string, supported: string[]): string | null` — picks a sensible default target given what the registry supports.

- [ ] **Step 1: Write failing test `tests/renderer/recommend.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { recommendTarget } from '../../src/renderer/src/recommend'

describe('recommendTarget', () => {
  it('prefers png for lossy/legacy sources', () => {
    expect(recommendTarget('bmp', ['png', 'webp'])).toBe('png')
    expect(recommendTarget('jpg', ['png', 'webp'])).toBe('webp')
  })

  it('returns null when nothing is supported', () => {
    expect(recommendTarget('xyz', [])).toBeNull()
  })

  it('falls back to first supported when preference unavailable', () => {
    expect(recommendTarget('png', ['avif'])).toBe('avif')
  })

  it('strips leading dot and lowercases', () => {
    expect(recommendTarget('.BMP', ['png'])).toBe('png')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- recommend`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/renderer/src/recommend.ts`**

```ts
const PREFERENCE: Record<string, string[]> = {
  bmp: ['png'], tif: ['png'], tiff: ['png'],
  png: ['webp'], jpg: ['webp'], jpeg: ['webp'],
  gif: ['png'], webp: ['png'], avif: ['png']
}

export function recommendTarget(srcExt: string, supported: string[]): string | null {
  const ext = srcExt.replace(/^\./, '').toLowerCase()
  for (const p of PREFERENCE[ext] ?? []) {
    if (supported.includes(p)) return p
  }
  return supported[0] ?? null
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- recommend`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/renderer/src/recommend.ts tests/renderer/recommend.test.ts
git commit -m "feat(renderer): recommend default target extension"
```

---

## Task 9: Pinia store + IPC client

**Files:**
- Create: `src/renderer/src/ipc.ts`, `src/renderer/src/stores/tasks.ts`
- Modify: `src/renderer/src/main.ts` (install pinia)

**Interfaces:**
- Consumes: `window.convbox` (`ConvboxApi`, Task 7), `recommendTarget` (Task 8), core types.
- Produces: `useTasksStore()` with reactive `tasks`, `paused`, `concurrency`, `outDir`, `openDirAfter`, and actions `init`, `dispose`, `addFiles`, `cancel`, `retry`, `togglePause`, `setConcurrency`, `chooseOutDir`, `setOverwrite`.

- [ ] **Step 1: Create `src/renderer/src/ipc.ts`**

```ts
import type { ConvboxApi } from '../../../shared/api'
export const api: ConvboxApi = window.convbox
```

- [ ] **Step 2: Create `src/renderer/src/stores/tasks.ts`**

```ts
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '../ipc'
import type { Task, TargetSpec } from '../../../../core'

export const useTasksStore = defineStore('tasks', () => {
  const tasks = ref<Task[]>([])
  const paused = ref(false)
  const concurrency = ref(3)
  const outDir = ref<string | null>(null) // null = same directory as source
  const overwrite = ref(false)
  const openDirAfter = ref(true)
  let off: (() => void) | null = null

  async function init(): Promise<void> {
    tasks.value = await api.snapshot()
    off = api.onProgress(e => {
      const t = tasks.value.find(x => x.id === e.taskId)
      if (!t) return
      t.status = e.status
      t.progress = e.progress
      t.outputs = e.outputs
      if (e.error) t.error = e.error
    })
  }

  function dispose(): void { off?.(); off = null }

  async function addFiles(files: { path: string; ext: string }[], targets: TargetSpec[]): Promise<void> {
    for (const f of files) await api.addTask(f.path, f.ext, targets)
    tasks.value = await api.snapshot()
  }

  async function refresh(): Promise<void> { tasks.value = await api.snapshot() }
  async function cancel(id: string): Promise<void> { await api.cancel(id); await refresh() }
  async function retry(id: string): Promise<void> { await api.retry(id); await refresh() }
  async function togglePause(): Promise<void> {
    paused.value = !paused.value
    paused.value ? await api.pause() : await api.resume()
  }
  async function setConcurrency(n: number): Promise<void> {
    concurrency.value = n; await api.setConcurrency(n)
  }
  async function setOverwrite(v: boolean): Promise<void> {
    overwrite.value = v; await api.setOverwrite(v)
  }
  async function chooseOutDir(): Promise<void> {
    const d = await api.chooseDirectory()
    if (d) { outDir.value = d; await api.setOutDir(d) }
  }
  async function useSameDir(): Promise<void> {
    outDir.value = null; await api.setOutDir(undefined)
  }

  return {
    tasks, paused, concurrency, outDir, overwrite, openDirAfter,
    init, dispose, addFiles, cancel, retry, togglePause, setConcurrency, setOverwrite, chooseOutDir, useSameDir
  }
})
```

- [ ] **Step 3: Modify `src/renderer/src/main.ts`** to install pinia and init the store

```ts
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './styles.css'

const app = createApp(App)
app.use(createPinia())
app.mount('#app')
```

(`App.vue` calls `store.init()` in its setup; created in Task 11. `styles.css` is created in Task 11.)

- [ ] **Step 4: Typecheck**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/src/ipc.ts src/renderer/src/stores/tasks.ts src/renderer/src/main.ts
git commit -m "feat(renderer): pinia task store + IPC client"
```

---

## Task 10: DropZone component

**Files:**
- Create: `src/renderer/src/components/DropZone.vue`

**Interfaces:**
- Consumes: `api.supportedTargets` (Task 7), `recommendTarget` (Task 8).
- Emits: Vue event `files-dropped` with payload `{ path: string; ext: string }[]`.

- [ ] **Step 1: Create `src/renderer/src/components/DropZone.vue`**

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { api } from '../ipc'
import { recommendTarget } from '../recommend'

const emit = defineEmits<{
  (e: 'files-dropped', files: { path: string; ext: string }[]): void
}>()

const dragging = ref(false)

function extOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
}

async function onDrop(ev: DragEvent): Promise<void> {
  ev.preventDefault()
  dragging.value = false
  const files: { path: string; ext: string }[] = []
  for (const f of ev.dataTransfer?.files ?? []) {
    const ext = extOf(f.name)
    const supported = await api.supportedTargets(ext)
    if (supported.length === 0) continue // unsupported source
    // f.path is available on Electron File objects
    const path = (f as unknown as { path: string }).path
    if (path) files.push({ path, ext })
  }
  if (files.length) emit('files-dropped', files)
}

function onDragOver(ev: DragEvent): void { ev.preventDefault(); dragging.value = true }
function onDragLeave(): void { dragging.value = false }

// keep recommendTarget referenced for future inline suggestions
void recommendTarget
</script>

<template>
  <div
    class="dropzone"
    :class="{ active: dragging }"
    @drop="onDrop"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
  >
    <div class="hint">＋ 拖入图片 / 文件夹到这里</div>
    <div class="sub">支持：jpg · png · webp · avif · gif · tiff · bmp</div>
  </div>
</template>

<style scoped>
.dropzone {
  border: 2px dashed #9aa4b2;
  border-radius: 12px;
  padding: 3rem 1rem;
  text-align: center;
  color: #5b6675;
  background: #fafbfc;
  transition: border-color .15s, background .15s;
}
.dropzone.active { border-color: #2f6fed; background: #eef4ff; color: #2f6fed; }
.hint { font-size: 1.1rem; font-weight: 600; }
.sub { font-size: .8rem; margin-top: .5rem; color: #97a1ae; }
</style>
```

- [ ] **Step 2: Typecheck**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/renderer/src/components/DropZone.vue
git commit -m "feat(renderer): DropZone with drag-drop + ext recognition"
```

---

## Task 11: TaskList, TaskRow, OutputSettings, ParamPanel + App wiring

**Files:**
- Create: `src/renderer/src/components/TaskList.vue`, `TaskRow.vue`, `OutputSettings.vue`, `ParamPanel.vue`
- Modify: `src/renderer/src/App.vue`, create `src/renderer/src/styles.css`

**Interfaces:**
- Consumes: `useTasksStore` (Task 9), `DropZone` (Task 10).

- [ ] **Step 1: Create `src/renderer/src/components/TaskRow.vue`**

```vue
<script setup lang="ts">
import type { Task } from '../../../../../core'
defineProps<{ task: Task }>()
defineEmits<{ (e: 'retry', id: string): void; (e: 'cancel', id: string): void }>()

const STATUS_TEXT: Record<string, string> = {
  queued: '排队中', running: '转换中', done: '完成', failed: '失败', canceled: '已取消'
}
function name(p: string): string {
  const seg = p.replace(/\\\\/g, '/').split('/')
  return seg[seg.length - 1] || p
}
</script>

<template>
  <div class="row" :class="task.status">
    <div class="name">{{ name(task.inputPath) }}</div>
    <div class="targets">→ {{ task.targets.map(t => t.targetExt).join(' + ') }}</div>
    <div class="bar"><div class="fill" :style="{ width: task.progress + '%' }"></div></div>
    <div class="status">{{ STATUS_TEXT[task.status] }}{{ task.status === 'running' ? ' ' + task.progress + '%' : '' }}</div>
    <div class="err" v-if="task.error">{{ task.error }}</div>
    <div class="actions">
      <button v-if="task.status === 'failed'" @click="$emit('retry', task.id)">重试</button>
      <button v-if="task.status === 'queued' || task.status === 'running'" @click="$emit('cancel', task.id)">取消</button>
    </div>
  </div>
</template>

<style scoped>
.row { display: grid; grid-template-columns: 1fr 90px 1fr 90px auto; gap: .5rem; align-items: center; padding: .5rem .25rem; border-bottom: 1px solid #eee; }
.row.failed { color: #c0392b; }
.name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bar { background: #eceff3; border-radius: 6px; height: 8px; overflow: hidden; }
.fill { background: #2f6fed; height: 100%; transition: width .2s; }
.row.done .fill { background: #2bb673; }
.status { font-size: .8rem; color: #6b7480; }
.err { grid-column: 1 / -1; font-size: .75rem; color: #c0392b; }
</style>
```

- [ ] **Step 2: Create `src/renderer/src/components/TaskList.vue`**

```vue
<script setup lang="ts">
import TaskRow from './TaskRow.vue'
import { useTasksStore } from '../stores/tasks'
const store = useTasksStore()
</script>

<template>
  <div class="list">
    <TaskRow
      v-for="t in store.tasks"
      :key="t.id"
      :task="t"
      @retry="store.retry"
      @cancel="store.cancel"
    />
    <div v-if="store.tasks.length === 0" class="empty">还没有任务</div>
  </div>
</template>

<style scoped>
.list { flex: 1; overflow: auto; }
.empty { color: #9aa4b2; padding: 2rem; text-align: center; }
</style>
```

- [ ] **Step 3: Create `src/renderer/src/components/OutputSettings.vue`**

```vue
<script setup lang="ts">
import { useTasksStore } from '../stores/tasks'
const store = useTasksStore()
</script>

<template>
  <div class="panel">
    <h3>输出设置</h3>
    <label><input type="radio" :checked="store.outDir === null" @change="store.useSameDir()" /> 同目录</label>
    <label><input type="radio" :checked="store.outDir !== null" @change="store.chooseOutDir()" /> 指定目录</label>
    <div v-if="store.outDir" class="path">{{ store.outDir }}</div>
    <label class="row">并发数
      <select :value="store.concurrency" @change="store.setConcurrency(Number(($event.target as HTMLSelectElement).value))">
        <option v-for="n in [1,2,3,4,6,8]" :key="n" :value="n">{{ n }}</option>
      </select>
    </label>
    <label class="row"><input type="checkbox" :checked="store.overwrite" @change="store.setOverwrite(($event.target as HTMLInputElement).checked)" /> 覆盖同名文件</label>
  </div>
</template>

<style scoped>
.panel { display: flex; flex-direction: column; gap: .5rem; }
h3 { margin: 0 0 .25rem; font-size: .95rem; }
label { font-size: .85rem; display: flex; gap: .35rem; align-items: center; }
label.row { justify-content: space-between; }
.path { font-size: .7rem; color: #97a1ae; word-break: break-all; }
select { font: inherit; }
</style>
```

- [ ] **Step 4: Create `src/renderer/src/components/ParamPanel.vue`** (pick target ext + image params for newly-dropped files)

```vue
<script setup lang="ts">
import { ref, watch } from 'vue'
import { api } from '../ipc'
import { recommendTarget } from '../recommend'
import type { TargetSpec } from '../../../../../core'

const props = defineProps<{ sourceExt: string | null }>()
const emit = defineEmits<{ (e: 'apply', targets: TargetSpec[]): void }>()

const supported = ref<string[]>([])
const chosen = ref<string[]>([])
const quality = ref(80)
const scale = ref<number | null>(null)

watch(() => props.sourceExt, async (ext) => {
  if (!ext) return
  supported.value = await api.supportedTargets(ext)
  const rec = recommendTarget(ext, supported.value)
  chosen.value = rec ? [rec] : []
}, { immediate: true })

function toggle(ext: string): void {
  const i = chosen.value.indexOf(ext)
  if (i >= 0) chosen.value.splice(i, 1); else chosen.value.push(ext)
}
function apply(): void {
  const targets: TargetSpec[] = chosen.value.map(targetExt => ({
    targetExt,
    params: { quality: quality.value, scale: scale.value ?? undefined }
  }))
  emit('apply', targets)
}
</script>

<template>
  <div class="panel" v-if="sourceExt">
    <h3>目标格式 ({{ sourceExt }})</h3>
    <div class="formats">
      <label v-for="ext in supported" :key="ext">
        <input type="checkbox" :checked="chosen.includes(ext)" @change="toggle(ext)" /> {{ ext }}
      </label>
    </div>
    <label class="row">质量 <input type="number" min="1" max="100" v-model.number="quality" /></label>
    <label class="row">缩放 <input type="number" step="0.1" min="0.1" max="4" :value="scale ?? ''" @input="scale = Number(($event.target as HTMLInputElement).value) || null" /></label>
    <button @click="apply">应用到待转换文件</button>
  </div>
</template>

<style scoped>
.panel { display: flex; flex-direction: column; gap: .5rem; }
h3 { margin: 0 0 .25rem; font-size: .95rem; }
.formats { display: flex; flex-wrap: wrap; gap: .35rem; }
label { font-size: .85rem; display: flex; gap: .25rem; align-items: center; }
label.row { justify-content: space-between; }
button { margin-top: .25rem; align-self: flex-start; }
</style>
```

- [ ] **Step 5: Create `src/renderer/src/styles.css`**

```css
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif; color: #1f2733; background: #fff; }
button { cursor: pointer; }
```

- [ ] **Step 6: Rewrite `src/renderer/src/App.vue`** to wire everything

```vue
<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import DropZone from './components/DropZone.vue'
import TaskList from './components/TaskList.vue'
import OutputSettings from './components/OutputSettings.vue'
import ParamPanel from './components/ParamPanel.vue'
import { useTasksStore } from './stores/tasks'
import type { TargetSpec } from '../../core'

const store = useTasksStore()
const pending = ref<{ path: string; ext: string }[]>([])
const pendingTargets = ref<TargetSpec[]>([])
const sourceExt = computed(() => pending.value[0]?.ext ?? null)

onMounted(() => store.init())
onUnmounted(() => store.dispose())

function onFiles(files: { path: string; ext: string }[]): void {
  pending.value.push(...files)
}
function onApply(targets: TargetSpec[]): void {
  pendingTargets.value = targets
  if (targets.length) {
    void store.addFiles(pending.value, targets)
    pending.value = []
  }
}
const summary = computed(() => {
  const c = store.tasks
  return `${c.length} 任务 · ${c.filter(t => t.status === 'done').length} 完成 · ${c.filter(t => t.status === 'running').length} 进行 · ${c.filter(t => t.status === 'queued').length} 排队`
})
</script>

<template>
  <div class="app">
    <header><h1>ConvBox</h1><button @click="store.togglePause()">{{ store.paused ? '继续' : '暂停' }}</button></header>
    <main>
      <aside class="left">
        <OutputSettings />
        <ParamPanel :source-ext="sourceExt" @apply="onApply" />
      </aside>
      <section class="right">
        <DropZone @files-dropped="onFiles" />
        <TaskList />
      </section>
    </main>
    <footer>{{ summary }}</footer>
  </div>
</template>

<style scoped>
.app { display: flex; flex-direction: column; height: 100vh; }
header { display: flex; align-items: center; justify-content: space-between; padding: .75rem 1rem; border-bottom: 1px solid #eee; }
header h1 { font-size: 1.1rem; margin: 0; }
main { flex: 1; display: grid; grid-template-columns: 240px 1fr; gap: 1rem; padding: 1rem; min-height: 0; }
.left { display: flex; flex-direction: column; gap: 1rem; overflow: auto; }
.right { display: flex; flex-direction: column; gap: 1rem; min-height: 0; }
footer { padding: .5rem 1rem; border-top: 1px solid #eee; font-size: .8rem; color: #6b7480; }
</style>
```

- [ ] **Step 7: Typecheck + manual smoke**

Run: `npm run typecheck`
Expected: no errors.
Run: `npm run dev`
Expected: window shows three-column layout, dropzone present, footer status bar. Drop a `.png` and it appears as a pending item; choose target + click 应用 → a task converts and a row appears with progress. Close when satisfied.

- [ ] **Step 8: Commit**

```bash
git add src/renderer/src/components src/renderer/src/App.vue src/renderer/src/styles.css
git commit -m "feat(renderer): task list, output settings, param panel, app shell"
```

---

## Task 12: End-to-end smoke test (Playwright + electron)

**Files:**
- Create: `vitest.e2e.config.ts`, `tests/e2e/smoke.spec.ts`
- Modify: none (uses built `out/`)

**Interfaces:**
- Consumes: built electron app (`out/main/index.js`), preload `window.convbox` API.

- [ ] **Step 1: Create `vitest.e2e.config.ts`**

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/e2e/**/*.spec.ts'],
    environment: 'node'
  }
})
```

- [ ] **Step 2: Create `tests/e2e/smoke.spec.ts`**

```ts
import { test, expect, _electron as electron } from '@playwright/test'
import { join } from 'node:path'
import { mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import sharp from 'sharp'

test('convert png -> webp end to end through the running app', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'convbox-e2e-'))
  const src = join(dir, 'in.png')
  await sharp({ create: { width: 10, height: 10, channels: 3, background: 'red' } }).png().toFile(src)

  const app = await electron.launch({ args: [join(__dirname, '../../out/main/index.js')] })
  const win = await app.firstWindow()
  await win.waitForTimeout(800)

  await win.evaluate(async (p) => {
    await (window as unknown as { convbox: { addTask: (a: string, b: string, c: unknown[]) => Promise<void> } })
      .convbox.addTask(p, 'png', [{ targetExt: 'webp' }])
  }, src)

  let done = false
  for (let i = 0; i < 40; i++) {
    const snap = await win.evaluate(() =>
      (window as unknown as { convbox: { snapshot: () => Array<{ status: string }> } }).convbox.snapshot())
    if (snap.some(t => t.status === 'done')) { done = true; break }
    await win.waitForTimeout(250)
  }
  expect(done).toBe(true)
  expect(existsSync(join(dir, 'in.webp'))).toBe(true)

  await app.close()
})
```

- [ ] **Step 3: Install Playwright browser driver, build the app, run the e2e test**

Run: `npx playwright install chromium`
Run: `npm run build`
Run: `npm run test:e2e`
Expected: the e2e test passes (png dropped via API → `in.webp` appears on disk).

- [ ] **Step 4: Final full check**

Run: `npm test && npm run test:e2e`
Expected: all unit + e2e green.

- [ ] **Step 5: Commit**

```bash
git add vitest.e2e.config.ts tests/e2e/smoke.spec.ts
git commit -m "test(e2e): playwright electron smoke for png->webp"
```

---

## Self-Review notes (resolved during writing)

- **Spec coverage:** four-layer architecture (Tasks 1, 7); pure-Node core (Tasks 2–6); image conversion via sharp incl. scale/quality (Task 4); TaskQueue with concurrency/failure isolation/pause/cancel/retry (Task 5); non-colliding naming + keep-source (Task 2); GUI three-column with dropzone/list/progress/retry/params (Tasks 9–11); Chinese copy + friendly errors (Tasks 4, 11); tests incl. GUI smoke (Tasks 2–8 unit, 12 e2e). Packaging, audio/video/docs, Office, html↔pdf, and CLI are **deliberately deferred to v1/v2** per the spec's milestone table — they are out of MVP scope by design, not gaps.
- **Type consistency:** `addTask(inputPath, sourceExt, targets)` signature is identical across TaskQueue → task-service → ipc → preload → store. `Task`, `TargetSpec`, `ProgressEvent`, `ImageParams` defined once in `src/core/types.ts` / `task-queue.ts` and re-exported through `src/core/index.ts`. `ConvboxApi` in `src/shared/api.ts` matches every preload method 1:1.
- **Known sharp limitation surfaced in code:** sharp cannot *write* bmp, so `WRITABLE` excludes bmp (Task 4) — `png→bmp` is intentionally unavailable in MVP and lands with ImageMagick in v2.
