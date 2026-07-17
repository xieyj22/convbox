# ConvBox 格式覆盖大扩展 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用最小架构改动把 ConvBox 的格式互转矩阵大幅铺开——文档 +7 格式、字幕互转、链式 doc→PDF、heic 只读源 + ico 写出。

**Architecture:** 沿用现有四层（types / converter-registry / converters / queue）。所有新格式都是「加 Converter + 注册」；唯一新概念是 `ChainedConverter`（构造注入 registry，convert 时懒查 `src→html→pdf` 两步）。格式清单集中到 `src/shared/formats.ts`，core 与 renderer 共用，根除展示墙过时。

**Tech Stack:** TypeScript、sharp 0.33（自带 libheif 解码）、bundled ffmpeg/pandoc 3.10、Electron printToPDF、vitest。

## Global Constraints

- 引擎二进制不动：复用 `vendor/ffmpeg-win64`、`vendor/pandoc-win32`（pandoc 3.10 已验支持 typst/ipynb/asciidoc/pptx/odt/org/rst 读写）。
- 不引新 npm 依赖（ico 用纯 JS 封装；heic 解码用 sharp 自带 libheif）。
- 不动 `TaskQueue`/`Task`/`TaskStatus` 类型、不动 IPC 契约（`src/shared/api.ts`）、不动进度语义。
- `ConversionParams` 不新增类型：字幕无参数，convert 接收 `undefined` 即可（Converter 接口本就允许）。
- pandoc 必须带 `-f/-t` 显式格式 id（实测 `.typst` 扩展名推断失败，默认退回 html）。
- 文风/注释跟随既有 converter（中文注释说明 why）。
- 每任务结束跑 `npm test` 全绿 + commit，分支 `feat/mvp`。
- 测试约定：core 单测在 `tests/core/*.test.ts`，import `../../src/core/...`；renderer 单测在 `tests/renderer/*.test.ts`。pandoc/ffmpeg 真引擎可用（`locateEngines(ROOT)`），Electron printToPdf 一律 stub。

参考设计：`docs/superpowers/specs/2026-07-17-convbox-format-expansion-design.md`

## File Structure

**新增**
- `src/shared/formats.ts` — 全格式域常量 + `domainOf` + `FORMAT_GROUPS`（core 与 renderer 共用的唯一来源）。
- `src/core/image-read.ts` — `readImage()` / `toPngBuffer()` 共享 helper（bmp 走 ffmpeg 中转，从 image-converter 抽出）。
- `src/core/converters/subtitle-converter.ts` — `SubtitleConverter`。
- `src/core/converters/chained-converter.ts` — `ChainedConverter`。
- `src/core/converters/ico-converter.ts` — `IcoConverter`（纯 JS ICO 封装）。
- `tests/core/image-read.test.ts`、`tests/core/subtitle-converter.test.ts`、`tests/core/chained-converter.test.ts`、`tests/core/ico-converter.test.ts`、`tests/shared/formats.test.ts`。

**修改**
- `src/core/converters/doc-converter.ts` — `DOCS` 从 shared 导入 + `-f/-t` 映射表。
- `src/core/converters/image-converter.ts` — READABLE +`heic`；改用 `readImage()`。
- `src/core/index.ts` — 注册 Subtitle/Ico/Chained；ChainedConverter 注入 registry。
- `src/renderer/src/defaults.ts` — 改用 shared 的 IMAGE/AUDIO/VIDEO/DOC + 加 SUBTITLE；`domainOf`/`Domain` re-export 自 shared；`defaultParams` 加 subtitle 分支。
- `src/renderer/src/recommend.ts` — 加 heic / 字幕 / 新文档偏好。
- `src/renderer/src/components/FormatsPanel.vue` — 改数据驱动（读 `FORMAT_GROUPS`）。
- 既有测试增补断言（doc/defaults/recommend）、`tests/core/integration-v1.test.ts` 加链式与字幕用例、`scripts/bench.ts` 加样本。

---

### Task 1: shared/formats.ts 格式常量集中

**Files:**
- Create: `src/shared/formats.ts`
- Create: `tests/shared/formats.test.ts`

**Interfaces:**
- Produces: `IMAGE/VIDEO/AUDIO/DOC/SUBTITLE`（`readonly string[]`）、`Domain`、`domainOf(ext): Domain`、`FORMAT_GROUPS: Array<{name:string; formats:readonly string[]}>`。后续任务从这里导入。

- [ ] **Step 1: Write the failing test**

Create `tests/shared/formats.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import {
  IMAGE, VIDEO, AUDIO, DOC, SUBTITLE,
  domainOf,
  FORMAT_GROUPS
} from '../../src/shared/formats'

describe('format constants', () => {
  it('IMAGE 含 heic（新只读源）', () => {
    expect((IMAGE as readonly string[]).includes('heic')).toBe(true)
    expect((IMAGE as readonly string[]).includes('jpg')).toBe(true)
  })

  it('DOC 含 7 个新格式', () => {
    for (const f of ['odt', 'pptx', 'rst', 'org', 'typst', 'ipynb', 'asciidoc']) {
      expect((DOC as readonly string[]).includes(f)).toBe(true)
    }
  })

  it('SUBTITLE 五格式', () => {
    expect([...SUBTITLE].sort()).toEqual(['ass', 'srt', 'ssa', 'sub', 'vtt'])
  })
})

describe('domainOf', () => {
  it('识别五域 + null', () => {
    expect(domainOf('jpg')).toBe('image')
    expect(domainOf('heic')).toBe('image')
    expect(domainOf('mp4')).toBe('video')
    expect(domainOf('wav')).toBe('audio')
    expect(domainOf('md')).toBe('doc')
    expect(domainOf('typst')).toBe('doc')
    expect(domainOf('srt')).toBe('subtitle')
    expect(domainOf('exe')).toBeNull()
  })

  it('规范化点号与大小写', () => {
    expect(domainOf('.PNG')).toBe('image')
    expect(domainOf('.HEIC')).toBe('image')
  })
})

describe('FORMAT_GROUPS', () => {
  it('含五个域标签', () => {
    expect(FORMAT_GROUPS.map(g => g.name)).toEqual(['图片', '视频', '音频', '文档', '字幕'])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/shared/formats.test.ts`
Expected: FAIL — `Cannot find module '../../src/shared/formats'`.

- [ ] **Step 3: Write minimal implementation**

Create `src/shared/formats.ts`:

```ts
// 全格式域定义：core 转换器与 renderer UI 共用的唯一来源（DRY）。
// 改格式清单只改这里，domainOf / defaults / FormatsPanel / converters 自动跟进。

export const IMAGE = [
  'jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff', 'bmp', 'svg', 'heic'
] as const
export const VIDEO = ['mp4', 'mkv', 'mov', 'avi', 'ts', 'webm'] as const
export const AUDIO = ['mp3', 'wav', 'm4a', 'flac', 'ogg', 'opus', 'aac'] as const
export const DOC = [
  'md', 'html', 'docx', 'epub', 'rtf', 'txt', 'latex',
  'odt', 'pptx', 'rst', 'org', 'typst', 'ipynb', 'asciidoc'
] as const
export const SUBTITLE = ['srt', 'vtt', 'ass', 'ssa', 'sub'] as const

export type Domain = 'image' | 'video' | 'audio' | 'doc' | 'subtitle' | null

const norm = (e: string) => e.replace(/^\./, '').toLowerCase()

export function domainOf(ext: string): Domain {
  const e = norm(ext)
  if ((IMAGE as readonly string[]).includes(e)) return 'image'
  if ((VIDEO as readonly string[]).includes(e)) return 'video'
  if ((AUDIO as readonly string[]).includes(e)) return 'audio'
  if ((DOC as readonly string[]).includes(e)) return 'doc'
  if ((SUBTITLE as readonly string[]).includes(e)) return 'subtitle'
  return null
}

// FormatsPanel 展示用：每域标签 + 该域全部已知格式（读或写均算"支持"）。
export const FORMAT_GROUPS: Array<{ name: string; formats: readonly string[] }> = [
  { name: '图片', formats: IMAGE },
  { name: '视频', formats: VIDEO },
  { name: '音频', formats: AUDIO },
  { name: '文档', formats: DOC },
  { name: '字幕', formats: SUBTITLE }
]
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/shared/formats.test.ts`
Expected: PASS（全部用例）。

- [ ] **Step 5: Run full suite to confirm no regression**

Run: `npm test`
Expected: PASS（既有测试不受影响——本任务仅新增文件）。

- [ ] **Step 6: Commit**

```bash
git add src/shared/formats.ts tests/shared/formats.test.ts
git commit -m "feat(shared): 格式域常量集中 (IMAGE/VIDEO/AUDIO/DOC/SUBTITLE + domainOf + FORMAT_GROUPS)"
```

---

### Task 2: DocConverter +7 格式 + -f/-t 显式格式 id

**Files:**
- Modify: `src/core/converters/doc-converter.ts`
- Modify: `tests/core/doc-converter.test.ts`

**Interfaces:**
- Consumes: `DOC` from `src/shared/formats`（Task 1）。
- Produces: `DocConverter` 声明 14×14 文档互转方向；convert 用 `-f <READ_ID[src]> -t <WRITE_ID[tgt]>`。

**背景**：实测 `pandoc in.md -o out.typst` 会因 `.typst` 扩展名推断失败退回 html，必须显式 `-t typst`。

- [ ] **Step 1: Write the failing test**

在 `tests/core/doc-converter.test.ts` 末尾 `describe` 内追加：

```ts
  it('声明新格式方向 (md -> typst / md -> odt)', () => {
    const d = new DocConverter(engines).directions
    expect(d.some(([s, t]) => s === 'md' && t === 'typst')).toBe(true)
    expect(d.some(([s, t]) => s === 'md' && t === 'odt')).toBe(true)
    expect(d.some(([s, t]) => s === 'asciidoc' && t === 'html')).toBe(true)
  })

  it('converts md -> typst（显式 -t typst，绕过扩展名推断失败）', async () => {
    const out = join(tmp, 'out.typst')
    await new DocConverter(engines).convert(srcMd, 'typst', undefined, out)
    expect(existsSync(out)).toBe(true)
    // typst 用 = 作标题，不应是 html 的 <h1>
    expect(readFileSync(out, 'utf8')).toContain('= 标题')
  })

  it('converts md -> odt', async () => {
    const out = join(tmp, 'out2.odt')
    await new DocConverter(engines).convert(srcMd, 'odt', undefined, out)
    expect(existsSync(out)).toBe(true)
    expect(readFileSync(out).length).toBeGreaterThan(0)
  })

  it('converts md -> plain txt（-t plain，非 markdown）', async () => {
    const out = join(tmp, 'out.txt')
    await new DocConverter(engines).convert(srcMd, 'txt', undefined, out)
    const text = readFileSync(out, 'utf8')
    expect(text).toContain('正文')
    expect(text).not.toContain('#')  // plain 不保留 markdown 标记
  })
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/doc-converter.test.ts`
Expected: FAIL — 新方向不存在 / typst 产出为 html。

- [ ] **Step 3: Write minimal implementation**

Replace `src/core/converters/doc-converter.ts` 全文：

```ts
import { spawn } from 'node:child_process'
import { extname } from 'node:path'
import { DOC } from '../../shared/formats'
import type { EnginePaths } from '../engine-locator'
import type { Converter, ConversionResult } from '../types'

// pandoc 扩展名 -> 读取/写入格式 id。实测 .typst 扩展名推断失败须显式 -t typst；
// .txt 写出用 plain writer（保留纯文本，不留 markdown 标记），读入按 markdown 容错。
const READ_ID: Record<string, string> = {
  md: 'markdown', html: 'html', docx: 'docx', epub: 'epub', rtf: 'rtf',
  txt: 'markdown', latex: 'latex', odt: 'odt', pptx: 'pptx', rst: 'rst',
  org: 'org', typst: 'typst', ipynb: 'ipynb', asciidoc: 'asciidoc'
}
const WRITE_ID: Record<string, string> = { ...READ_ID, txt: 'plain' }

const norm = (e: string) => e.replace(/^\./, '').toLowerCase()

function buildDirections(): Array<[string, string]> {
  const docs = DOC as readonly string[]
  const dirs: Array<[string, string]> = []
  for (const s of docs) for (const t of docs) if (s !== t) dirs.push([s, t])
  return dirs
}

export class DocConverter implements Converter {
  readonly directions = buildDirections()
  constructor(private engines: EnginePaths) {}

  async convert(
    inputPath: string,
    targetExt: string,
    _params: unknown,
    outputPath: string
  ): Promise<ConversionResult> {
    const src = norm(extname(inputPath))
    const tgt = norm(targetExt)
    return new Promise<ConversionResult>((resolve, reject) => {
      const args = [inputPath]
      if (READ_ID[src]) args.push('-f', READ_ID[src])
      if (WRITE_ID[tgt]) args.push('-t', WRITE_ID[tgt])
      args.push('-o', outputPath)
      const p = spawn(this.engines.pandoc, args)
      let stderr = ''
      p.stderr.on('data', (d) => (stderr += d))
      p.on('error', reject)
      p.on('close', (code) => {
        if (code === 0) resolve({ outputPath })
        else reject(new Error(`pandoc 失败 (code ${code})：${stderr.slice(-500)}`))
      })
    })
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/core/doc-converter.test.ts`
Expected: PASS（含既有 md→html/md→docx + 4 个新用例）。

- [ ] **Step 5: Run full suite**

Run: `npm test`
Expected: PASS。

- [ ] **Step 6: Commit**

```bash
git add src/core/converters/doc-converter.ts tests/core/doc-converter.test.ts
git commit -m "feat(doc): +7 格式 (odt/pptx/rst/org/typst/ipynb/asciidoc) + 显式 -f/-t 绕过 typst 推断失败"
```

---

### Task 3: 图像块——heic 只读源 + ico 写出 + 共享 read helper

**Files:**
- Create: `src/core/image-read.ts`
- Create: `src/core/converters/ico-converter.ts`
- Create: `tests/core/image-read.test.ts`
- Create: `tests/core/ico-converter.test.ts`
- Modify: `src/core/converters/image-converter.ts`（READABLE +heic；改用 readImage）

**Interfaces:**
- Produces: `readImage(inputPath, engines?): { pipeline: sharp.Sharp; tmpPath?: string }`、`toPngBuffer(inputPath, engines?): Promise<Buffer>`。
- Produces: `IcoConverter`（directions = READABLE 全集 × `ico`；convert 读图→PNG buffer→ICO 封装）。
- ImageConverter READABLE 新增 `heic`。

**子步 3A：抽出 readImage helper**

- [ ] **Step 1: Write the failing test**

Create `tests/core/image-read.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import sharp from 'sharp'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { locateEngines } from '../../src/core/engine-locator'
import { toPngBuffer, readImage } from '../../src/core/image-read'

const ROOT = join(__dirname, '..', '..')
const engines = locateEngines(ROOT)
const tmp = mkdtempSync(join(tmpdir(), 'convbox-imgread-'))

describe('image-read', () => {
  it('readImage 直读 png，无 tmpPath', async () => {
    const png = join(tmp, 'r.png')
    await sharp({ create: { width: 4, height: 4, channels: 3, background: 'blue' } }).png().toFile(png)
    const { pipeline, tmpPath } = readImage(png)
    expect(tmpPath).toBeUndefined()
    const meta = await pipeline.metadata()
    expect(meta.format).toBe('png')
  })

  it('toPngBuffer 读 png 返回合法 PNG 签名', async () => {
    const png = join(tmp, 'r2.png')
    await sharp({ create: { width: 6, height: 6, channels: 3, background: 'green' } }).png().toFile(png)
    const buf = await toPngBuffer(png)
    // PNG magic: 89 50 4E 47
    expect(buf.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  })

  it('toPngBuffer 经 ffmpeg 解码 bmp 并清理临时文件', async () => {
    const bmp = join(tmp, 'r.bmp')
    // ffmpeg 生成一张真 bmp
    const { spawnSync } = require('node:child_process')
    spawnSync(engines.ffmpeg, ['-y', '-f', 'lavfi', '-i', 'color=c=red:s=8x8:d=1', '-frames:v', '1', bmp])
    const buf = await toPngBuffer(bmp, engines)
    expect(buf.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/image-read.test.ts`
Expected: FAIL — module 不存在。

- [ ] **Step 3: Write minimal implementation**

Create `src/core/image-read.ts`:

```ts
import sharp from 'sharp'
import { spawnSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { EnginePaths } from './engine-locator'

export interface ReadResult {
  pipeline: sharp.Sharp
  /** bmp 源经 ffmpeg 中转产生的临时 png；调用方 finally 删除。直读时为 undefined。 */
  tmpPath?: string
}

/**
 * 读图像为 sharp pipeline。bmp 多数预编译版 sharp 无加载器→经 ffmpeg 解码成临时 png；
 * 其余（jpg/png/webp/avif/gif/tif/svg/heic）sharp 直读（libheif 自带 heic 解码）。
 */
export function readImage(inputPath: string, engines?: EnginePaths): ReadResult {
  const isBmp = inputPath.toLowerCase().endsWith('.bmp')
  if (!isBmp) return { pipeline: sharp(inputPath) }
  if (!engines) throw new Error('读取 .bmp 需要 ffmpeg 引擎但未注入')
  const tmp = join(tmpdir(), `convbox-bmp-${process.pid}-${Math.round(performance.now())}.png`)
  const r = spawnSync(engines.ffmpeg, ['-y', '-i', inputPath, tmp], { encoding: 'utf8' })
  if (r.status !== 0 || !existsSync(tmp)) {
    throw new Error(`.bmp 解码失败（ffmpeg）：${r.stderr?.slice(-300) ?? 'unknown'}`)
  }
  return { pipeline: sharp(tmp), tmpPath: tmp }
}

/** 读图 → PNG buffer（IcoConverter 用）。内部清理 bmp 临时文件。 */
export async function toPngBuffer(inputPath: string, engines?: EnginePaths): Promise<Buffer> {
  const { pipeline, tmpPath } = readImage(inputPath, engines)
  try {
    return await pipeline.png().toBuffer()
  } finally {
    if (tmpPath) rmSync(tmpPath, { force: true })
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/core/image-read.test.ts`
Expected: PASS。

- [ ] **Step 5: Refactor image-converter to use readImage**

Modify `src/core/converters/image-converter.ts`:
- READABLE 加 `'heic'`。
- 删除内联 `decodeBmp`，改用 `readImage`。

Replace the file's import block, READABLE, and the convert body. Concretely:

1. 顶部 import 改为：
```ts
import sharp from 'sharp'
import { rmSync } from 'node:fs'
import type { EnginePaths } from '../engine-locator'
import { readImage } from '../image-read'
import type { Converter, ConversionResult, ImageParams } from '../types'

// sharp (libvips) can READ these；bmp 经 ffmpeg 中转、svg/heic 直读（libheif 自带 heic 解码）。三者均为只读源。
const READABLE = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff', 'bmp', 'svg', 'heic']
// sharp can WRITE these (bmp/heic/svg excluded — ico 由 IcoConverter 单独封装)。
const WRITABLE = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff']
```
2. 删除 `decodeBmp` 方法整段。
3. `convert` 方法体替换为：
```ts
  async convert(
    inputPath: string,
    targetExt: string,
    params: ImageParams | undefined,
    outputPath: string,
    _onProgress?: (fraction: number) => void
  ): Promise<ConversionResult> {
    const ext = targetExt.replace(/^\./, '').toLowerCase()
    const { pipeline: initial, tmpPath } = readImage(inputPath, this.engines)
    try {
      let pipeline = initial

      if (params?.scale && params.scale > 0 && params.scale !== 1) {
        const meta = await pipeline.metadata()
        if (meta.width) pipeline = pipeline.resize(Math.round(meta.width * params.scale))
      }

      const opts: { quality?: number } = {}
      if (params?.quality !== undefined) opts.quality = params.quality

      switch (ext) {
        case 'jpg':
        case 'jpeg':
          await pipeline.jpeg(opts).toFile(outputPath); break
        case 'png':
          await pipeline.png().toFile(outputPath); break
        case 'webp':
          await pipeline.webp({ ...opts, ...(params?.effort !== undefined ? { effort: params.effort } : {}) }).toFile(outputPath); break
        case 'avif':
          await pipeline.avif({ ...opts, effort: params?.effort ?? AVIF_DEFAULT_EFFORT }).toFile(outputPath); break
        case 'gif':
          await pipeline.gif().toFile(outputPath); break
        case 'tif':
        case 'tiff':
          await pipeline.tiff().toFile(outputPath); break
        default:
          throw new Error(`sharp 暂不支持输出 .${ext}`)
      }
      return { outputPath }
    } finally {
      if (tmpPath) rmSync(tmpPath, { force: true })
    }
  }
```
（保留 `AVIF_DEFAULT_EFFORT` 常量与 `buildDirections`、类声明/构造不变。）

- [ ] **Step 6: Run image-converter tests + full suite**

Run: `npx vitest run tests/core/image-converter.test.ts && npm test`
Expected: PASS（既有 6 用例不受影响；heic 已加入 READABLE 但无真 heic 样本，解码留 smoke）。

**子步 3B：IcoConverter**

- [ ] **Step 7: Write the failing test**

Create `tests/core/ico-converter.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import sharp from 'sharp'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IcoConverter } from '../../src/core/converters/ico-converter'

const tmp = mkdtempSync(join(tmpdir(), 'convbox-ico-'))
let srcPng: string

beforeAll(async () => {
  srcPng = join(tmp, 'in.png')
  await sharp({ create: { width: 32, height: 32, channels: 4, background: '#3366ccff' } }).png().toFile(srcPng)
})
import { beforeAll } from 'vitest'

describe('IcoConverter', () => {
  it('声明所有可读图像源 -> ico', () => {
    const d = new IcoConverter().directions
    expect(d.some(([s, t]) => s === 'png' && t === 'ico')).toBe(true)
    expect(d.some(([s, t]) => s === 'heic' && t === 'ico')).toBe(true)
    expect(d.some(([, t]) => t !== 'ico')).toBe(false)  // 仅 ico 为目标
  })

  it('png -> ico 产出合法 ICO（magic + 嵌入 PNG）', async () => {
    const out = join(tmp, 'out.ico')
    const res = await new IcoConverter().convert(srcPng, 'ico', undefined, out)
    expect(res.outputPath).toBe(out)
    expect(existsSync(out)).toBe(true)
    const buf = readFileSync(out)
    // ICONDIR: reserved=0, type=1(ICO), count=1
    expect(buf.subarray(0, 6)).toEqual(Buffer.from([0, 0, 1, 0, 1, 0]))
    // ICONDIRENTRY offset 字段（字节 12-15）= 22 (6+16)
    expect(buf.readUInt32LE(12)).toBe(22)
    // payload 从 offset 22 开始应为 PNG magic
    expect(buf.subarray(22, 26)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  })
})
```

> 注：`beforeAll` 与 `import { beforeAll }` 顺序——实际写文件时把 `import { describe, it, expect, beforeAll } from 'vitest'` 合并到顶部一行，避免重复 import。最终文件顶部用单行：`import { describe, it, expect, beforeAll } from 'vitest'`。

- [ ] **Step 8: Run test to verify it fails**

Run: `npx vitest run tests/core/ico-converter.test.ts`
Expected: FAIL — module 不存在。

- [ ] **Step 9: Write minimal implementation**

Create `src/core/converters/ico-converter.ts`:

```ts
import { writeFileSync } from 'node:fs'
import type { EnginePaths } from '../engine-locator'
import { toPngBuffer } from '../image-read'
import type { Converter, ConversionResult } from '../types'

// 所有 sharp 可读图像源均可作为 ico 输入（含 bmp 经 ffmpeg 中转、heic 解码）。
const SOURCES = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff', 'bmp', 'svg', 'heic']

function buildDirections(): Array<[string, string]> {
  return SOURCES.map((s) => [s, 'ico'] as [string, string])
}

/**
 * 把任意可读图像封装成 Windows ICO（PNG-based，Vista+ 通用，favicon 友好）。
 * 单图单尺寸（输入原尺寸）；多尺寸留后续。仅作写出目标，sharp 不读 ico。
 */
export class IcoConverter implements Converter {
  readonly directions = buildDirections()
  constructor(private engines?: EnginePaths) {}

  async convert(
    inputPath: string,
    _targetExt: string,
    _params: unknown,
    outputPath: string
  ): Promise<ConversionResult> {
    const png = await toPngBuffer(inputPath, this.engines)
    writeFileSync(outputPath, encodeIco(png))
    return { outputPath }
  }
}

/** ICO 容器：ICONDIR(6) + ICONDIRENTRY(16) + PNG payload。 */
function encodeIco(png: Buffer): Buffer {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // reserved
  header.writeUInt16LE(1, 2) // type = ICO
  header.writeUInt16LE(1, 4) // image count
  const entry = Buffer.alloc(16)
  entry.writeUInt8(0, 0)             // width (0 = 256)
  entry.writeUInt8(0, 1)             // height
  entry.writeUInt8(0, 2)             // color count (0 = ≥256)
  entry.writeUInt8(0, 3)             // reserved
  entry.writeUInt16LE(1, 4)          // color planes
  entry.writeUInt16LE(32, 6)         // bits per pixel
  entry.writeUInt32LE(png.length, 8) // image size
  entry.writeUInt32LE(22, 12)        // offset to image data (6+16)
  return Buffer.concat([header, entry, png])
}
```

- [ ] **Step 10: Run test to verify it passes**

Run: `npx vitest run tests/core/ico-converter.test.ts`
Expected: PASS。

- [ ] **Step 11: Run full suite**

Run: `npm test`
Expected: PASS。

- [ ] **Step 12: Commit**

```bash
git add src/core/image-read.ts src/core/converters/ico-converter.ts src/core/converters/image-converter.ts tests/core/image-read.test.ts tests/core/ico-converter.test.ts
git commit -m "feat(image): heic 只读源 + ico 写出 + 抽 readImage/toPngBuffer 共享 helper"
```

---

### Task 4: SubtitleConverter 字幕互转

**Files:**
- Create: `src/core/converters/subtitle-converter.ts`
- Create: `tests/core/subtitle-converter.test.ts`

**Interfaces:**
- Consumes: `SUBTITLE` from `src/shared/formats`；`EnginePaths`。
- Produces: `SubtitleConverter`（directions = SUBTITLE 两两互转；convert spawn ffmpeg，必要时 `-c:s` 兜底）。

- [ ] **Step 1: Write the failing test**

Create `tests/core/subtitle-converter.test.ts`:

```ts
import { describe, it, expect, beforeAll } from 'vitest'
import { writeFileSync, mkdtempSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { locateEngines } from '../../src/core/engine-locator'
import { SubtitleConverter } from '../../src/core/converters/subtitle-converter'

const ROOT = join(__dirname, '..', '..')
const engines = locateEngines(ROOT)
const tmp = mkdtempSync(join(tmpdir(), 'convbox-sub-'))
let srcSrt: string

beforeAll(() => {
  srcSrt = join(tmp, 'in.srt')
  writeFileSync(srcSrt, '1\n00:00:01,000 --> 00:00:03,000\n你好字幕\n\n')
})

describe('SubtitleConverter', () => {
  it('声明字幕互转方向', () => {
    const d = new SubtitleConverter(engines).directions
    expect(d.some(([s, t]) => s === 'srt' && t === 'vtt')).toBe(true)
    expect(d.some(([s, t]) => s === 'vtt' && t === 'ass')).toBe(true)
    expect(d.some(([s, t]) => s === 'srt' && t === 'srt')).toBe(false) // 不含同源
  })

  it('srt -> vtt 产出 WEBVTT 头', async () => {
    const out = join(tmp, 'out.vtt')
    await new SubtitleConverter(engines).convert(srcSrt, 'vtt', undefined, out)
    expect(existsSync(out)).toBe(true)
    expect(readFileSync(out, 'utf8')).toContain('WEBVTT')
    expect(readFileSync(out, 'utf8')).toContain('你好字幕')
  })

  it('srt -> ass 产出 [Events]', async () => {
    const out = join(tmp, 'out.ass')
    await new SubtitleConverter(engines).convert(srcSrt, 'ass', undefined, out)
    expect(readFileSync(out, 'utf8')).toContain('[Events]')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/subtitle-converter.test.ts`
Expected: FAIL — module 不存在。

- [ ] **Step 3: Write minimal implementation**

Create `src/core/converters/subtitle-converter.ts`:

```ts
import { spawn } from 'node:child_process'
import { SUBTITLE } from '../../shared/formats'
import type { EnginePaths } from '../engine-locator'
import type { Converter, ConversionResult } from '../types'

const SUB = SUBTITLE as readonly string[]

function buildDirections(): Array<[string, string]> {
  const dirs: Array<[string, string]> = []
  for (const s of SUB) for (const t of SUB) if (s !== t) dirs.push([s, t])
  return dirs
}

// 已知需要显式 -c:s 的方向（其余 ffmpeg 按输出扩展名自选编码器）。
// ass/ssa 输出若缺 -c:s ass，部分 ffmpeg 版本会复用输入 codec 导致容器不匹配。
const CODEC: Record<string, string> = {
  ass: 'ass',
  ssa: 'ass'
}

export class SubtitleConverter implements Converter {
  readonly directions = buildDirections()
  constructor(private engines: EnginePaths) {}

  async convert(
    inputPath: string,
    targetExt: string,
    _params: unknown,
    outputPath: string
  ): Promise<ConversionResult> {
    const ext = targetExt.replace(/^\./, '').toLowerCase()
    const args = ['-y', '-i', inputPath]
    if (CODEC[ext]) args.push('-c:s', CODEC[ext])
    args.push(outputPath)
    return new Promise<ConversionResult>((resolve, reject) => {
      const p = spawn(this.engines.ffmpeg, args)
      let stderr = ''
      p.stderr.on('data', (d) => (stderr += d))
      p.on('error', reject)
      p.on('close', (code) => {
        if (code === 0) resolve({ outputPath })
        else reject(new Error(`ffmpeg 字幕失败 (code ${code})：${stderr.slice(-500)}`))
      })
    })
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/core/subtitle-converter.test.ts`
Expected: PASS。

- [ ] **Step 5: Run full suite**

Run: `npm test`
Expected: PASS。

- [ ] **Step 6: Commit**

```bash
git add src/core/converters/subtitle-converter.ts tests/core/subtitle-converter.test.ts
git commit -m "feat(subtitle): srt/vtt/ass/ssa/sub 字幕互转 (ffmpeg)"
```

---

### Task 5: ChainedConverter 链式 doc→PDF + 注册装配

**Files:**
- Create: `src/core/converters/chained-converter.ts`
- Create: `tests/core/chained-converter.test.ts`
- Modify: `src/core/index.ts`（注册新 converter；ChainedConverter 注入 registry）

**Interfaces:**
- Consumes: `ConverterRegistry`（注入，懒查 lookup）；`DOC` from shared。
- Produces: `ChainedConverter`（directions = `DOC.filter(s=>s!=='html').map(s=>[s,'pdf'])`；convert 经 `src→html→pdf`）。
- `index.ts` 新装配顺序：Image / AudioVideo / Doc / Subtitle / Ico / HtmlPdf / **Chained（注入 registry）**。

- [ ] **Step 1: Write the failing test**

Create `tests/core/chained-converter.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { ConverterRegistry } from '../../src/core/converter-registry'
import { ChainedConverter } from '../../src/core/converters/chained-converter'
import type { Converter } from '../../src/core/types'

// 记录调用顺序 + 产出假文件的 stub converter。
function recorder(name: string, writeTag: string): { conv: Converter; calls: string[] } {
  const calls: string[] = []
  const conv: Converter = {
    directions: [],
    async convert(_input, _tgt, _params, outputPath) {
      calls.push(name)
      require('node:fs').writeFileSync(outputPath, writeTag, 'utf8')
      return { outputPath }
    }
  }
  return { conv, calls }
}

describe('ChainedConverter', () => {
  it('声明 doc -> pdf 方向（不含 html，html 已直连）', () => {
    const r = new ConverterRegistry()
    const c = new ChainedConverter(r)
    expect(c.directions.some(([s, t]) => s === 'md' && t === 'pdf')).toBe(true)
    expect(c.directions.some(([s, t]) => s === 'docx' && t === 'pdf')).toBe(true)
    expect(c.directions.some(([s, t]) => s === 'html' && t === 'pdf')).toBe(false)
  })

  it('convert 经 src->html->pdf 两步，中间文件清理', async () => {
    const r = new ConverterRegistry()
    const step1 = recorder('md->html', '<html>')
    const step2 = recorder('html->pdf', '%PDF')
    r.register({ directions: [['md', 'html']], convert: step1.conv.convert })
    r.register({ directions: [['html', 'pdf']], convert: step2.conv.convert })

    const tmp = require('node:os').tmpdir()
    const { join } = require('node:path')
    const input = join(tmp, `cbox-chain-in-${process.pid}.md`)
    const out = join(tmp, `cbox-chain-out-${process.pid}.pdf`)
    require('node:fs').writeFileSync(input, '# x\n', 'utf8')

    await new ChainedConverter(r).convert(input, 'pdf', undefined, out)
    expect(step1.calls).toEqual(['md->html'])
    expect(step2.calls).toEqual(['html->pdf'])
    expect(require('node:fs').readFileSync(out, 'utf8')).toBe('%PDF')
  })

  it('第一步失败时不调第二步，抛带阶段信息错误', async () => {
    const r = new ConverterRegistry()
    r.register({
      directions: [['md', 'html']],
      async convert() { throw new Error('pandoc boom') }
    })
    const step2 = recorder('html->pdf', '%PDF')
    r.register({ directions: [['html', 'pdf']], convert: step2.conv.convert })

    const tmp = require('node:os').tmpdir()
    const { join } = require('node:path')
    const input = join(tmp, `cbox-chain-fail-${process.pid}.md`)
    require('node:fs').writeFileSync(input, '# x\n', 'utf8')

    await expect(
      new ChainedConverter(r).convert(input, 'pdf', undefined, join(tmp, 'no.pdf'))
    ).rejects.toThrow(/doc -> pdf/)
    expect(step2.calls.length).toBe(0)
  })

  it('缺少 html->pdf 步骤时抛清晰错误', async () => {
    const r = new ConverterRegistry()
    r.register({ directions: [['md', 'html']], async convert(_i, _t, _p, o) { return { outputPath: o } } })
    const tmp = require('node:os').tmpdir()
    const { join } = require('node:path')
    const input = join(tmp, `cbox-chain-nostep-${process.pid}.md`)
    require('node:fs').writeFileSync(input, '# x\n', 'utf8')
    await expect(
      new ChainedConverter(r).convert(input, 'pdf', undefined, join(tmp, 'no.pdf'))
    ).rejects.toThrow(/html -> pdf/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/chained-converter.test.ts`
Expected: FAIL — module 不存在。

- [ ] **Step 3: Write minimal implementation**

Create `src/core/converters/chained-converter.ts`:

```ts
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { DOC } from '../../shared/formats'
import type { ConverterRegistry } from '../converter-registry'
import type { Converter, ConversionResult } from '../types'

// 任意 pandoc 文档 -> pdf，途经 html：src -> html（DocConverter）-> pdf（HtmlPdfConverter）。
// html 本身已直连 html->pdf，故 directions 排除 html 源。
function buildDirections(): Array<[string, string]> {
  const docs = DOC as readonly string[]
  return docs.filter((s) => s !== 'html').map((s) => [s, 'pdf'] as [string, string])
}

export class ChainedConverter implements Converter {
  readonly directions = buildDirections()
  // 懒查找 registry：规避注册顺序耦合（convert 时才查 html->pdf）。
  constructor(private registry: ConverterRegistry) {}

  async convert(
    inputPath: string,
    _targetExt: string,
    _params: unknown,
    outputPath: string,
    onProgress?: (fraction: number) => void
  ): Promise<ConversionResult> {
    const src = extname(inputPath).replace(/^\./, '').toLowerCase()
    const step1 = this.registry.lookup(src, 'html')
    const step2 = this.registry.lookup('html', 'pdf')
    if (!step1) throw new Error(`链式转换缺少 ${src} -> html 步骤`)
    if (!step2) throw new Error(`链式转换缺少 html -> pdf 步骤`)

    const tmp = join(tmpdir(), `convbox-chain-${process.pid}-${Math.round(performance.now())}.html`)
    try {
      await step1.convert(inputPath, 'html', undefined, tmp, (f) => onProgress?.(f * 0.5))
      await step2.convert(tmp, 'pdf', undefined, outputPath, (f) => onProgress?.(0.5 + f * 0.5))
      return { outputPath }
    } catch (e) {
      throw new Error(`doc -> pdf 失败：${(e as Error).message}`)
    } finally {
      rmSync(tmp, { force: true })
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/core/chained-converter.test.ts`
Expected: PASS。

- [ ] **Step 5: Wire converters into createRegistry**

Modify `src/core/index.ts` —— 在 import 区加：

```ts
import { SubtitleConverter } from './converters/subtitle-converter'
import { IcoConverter } from './converters/ico-converter'
import { ChainedConverter } from './converters/chained-converter'
```

替换 `createRegistry` 函数体为：

```ts
export function createRegistry(enginesBaseDir: string, printToPdf?: PrintToPdf): ConverterRegistry {
  const r = new ConverterRegistry()
  const engines = locateEngines(enginesBaseDir)
  r.register(new ImageConverter(engines))
  r.register(new AudioVideoConverter(engines))
  r.register(new DocConverter(engines))
  r.register(new SubtitleConverter(engines))
  r.register(new IcoConverter(engines))
  if (printToPdf) {
    r.register(new HtmlPdfConverter(printToPdf))
    r.register(new ChainedConverter(r)) // 依赖 html->pdf，故在 HtmlPdf 之后；懒查找使先后无影响
  }
  return r
}
```

> 注意：ChainedConverter 仅在 printToPdf 注入时注册（html→pdf 也依赖它）。测试环境无 printToPdf 时不挂链式，合理。

- [ ] **Step 6: Run full suite**

Run: `npm test`
Expected: PASS（含集成测试 integration-v1，无 printToPdf 时不触发链式）。

- [ ] **Step 7: Commit**

```bash
git add src/core/converters/chained-converter.ts src/core/index.ts tests/core/chained-converter.test.ts
git commit -m "feat(convert): ChainedConverter 链式 doc->PDF (途经 html, registry 懒查找) + 注册装配"
```

---

### Task 6: Renderer 同步（defaults / recommend / FormatsPanel 数据驱动）

**Files:**
- Modify: `src/renderer/src/defaults.ts`
- Modify: `src/renderer/src/recommend.ts`
- Modify: `src/renderer/src/components/FormatsPanel.vue`
- Modify: `tests/renderer/defaults.test.ts`
- Modify: `tests/renderer/recommend.test.ts`

**Interfaces:**
- Consumes: `IMAGE/AUDIO/VIDEO/DOC/SUBTITLE/domainOf/Domain` from `src/shared/formats`。

- [ ] **Step 1: Write the failing tests**

追加到 `tests/renderer/defaults.test.ts`：

```ts
import { domainOf, defaultParams } from '../../src/renderer/src/defaults'

// （既有 describe 保留）追加：
describe('domainOf 新域', () => {
  it('识别 subtitle 与 heic/新文档', () => {
    expect(domainOf('srt')).toBe('subtitle')
    expect(domainOf('vtt')).toBe('subtitle')
    expect(domainOf('heic')).toBe('image')
    expect(domainOf('typst')).toBe('doc')
  })
})
```
（顶部既有 `import { domainOf, defaultParams }` 已存在，无需重复；仅追加新 describe。）

追加到 `tests/renderer/recommend.test.ts`：

```ts
  it('heic 推荐 jpg', () => {
    expect(recommendTarget('heic', ['jpg', 'png', 'webp'])).toBe('jpg')
  })

  it('字幕推荐互通格式', () => {
    expect(recommendTarget('srt', ['vtt', 'ass', 'srt'])).toBe('vtt')
    expect(recommendTarget('ass', ['srt', 'vtt'])).toBe('srt')
  })
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/renderer/defaults.test.ts tests/renderer/recommend.test.ts`
Expected: FAIL — heic/srt 未识别或无偏好。

- [ ] **Step 3: Update defaults.ts**

Replace `src/renderer/src/defaults.ts` 全文：

```ts
import { IMAGE, AUDIO, VIDEO, DOC, SUBTITLE, domainOf, type Domain } from '../../shared/formats'
import type { ConversionParams } from '../../core/types'

// domainOf/Domain 自 shared re-export，供既有 import 保持兼容。
export { domainOf, Domain }

/** 弹窗添加文件的每域默认参数（高级参数仍走 ParamPanel 单类型流）。 */
export function defaultParams(ext: string): ConversionParams | undefined {
  switch (domainOf(ext)) {
    case 'image':
      return { quality: 80 }
    case 'video':
      return { crf: 23, preset: 'medium', audioBitrate: '128k' }
    case 'audio':
      return { bitrate: '192k' }
    default: // doc / subtitle / 未知：无默认参数
      return undefined
  }
}

// 暴露域列表（部分调用方/未来可能用）；保持向后兼容。
export { IMAGE, AUDIO, VIDEO, DOC, SUBTITLE }
```

- [ ] **Step 4: Update recommend.ts**

在 `src/renderer/src/recommend.ts` 的 `PREFERENCE` 对象内追加键：

```ts
const PREFERENCE: Record<string, string[]> = {
  // ...既有键保留...
  heic: ['jpg'],
  // 字幕互通偏好
  srt: ['vtt'],
  vtt: ['srt'],
  ass: ['srt'],
  ssa: ['srt'],
  sub: ['srt']
}
```
（在 `html: ['pdf']` 之后、对象闭合前插入；不动 `recommendTarget` 函数。）

- [ ] **Step 5: Update FormatsPanel.vue 改数据驱动**

Replace `src/renderer/src/components/FormatsPanel.vue` 的 `<script setup>` 块为：

```ts
<script setup lang="ts">
import { FORMAT_GROUPS } from '../../../shared/formats'
</script>
```

Replace `<template>` 内的 `.group` 渲染为：

```html
  <div class="group" v-for="g in FORMAT_GROUPS" :key="g.name">
    <span class="gname">{{ g.name }}</span>
    <span v-for="f in g.formats" :key="f" class="chip">{{ f }}</span>
  </div>
```
（删除硬编码 GROUPS；标题副标 `v1` 改为 `v2`。`<style>` 不动。）

- [ ] **Step 6: Run renderer tests + full suite + typecheck**

Run: `npx vitest run tests/renderer/ && npm test && npm run typecheck`
Expected: PASS（typecheck 确认 Vue/TS 无类型错）。

- [ ] **Step 7: Commit**

```bash
git add src/renderer/src/defaults.ts src/renderer/src/recommend.ts src/renderer/src/components/FormatsPanel.vue tests/renderer/defaults.test.ts tests/renderer/recommend.test.ts
git commit -m "feat(ui): defaults/recommend/FormatsPanel 同步新格式 + 展示墙数据驱动 (shared FORMAT_GROUPS)"
```

---

### Task 7: 集成测试 + bench + 真机冒烟清单 + 打包验证

**Files:**
- Modify: `tests/core/integration-v1.test.ts`
- Modify: `scripts/bench.ts`
- Create: `docs/superpowers/smoke-checklist-format-expansion.md`

**Interfaces:**
- Consumes: Task 1–6 全部产出。

- [ ] **Step 1: 加集成用例（含链式 md→pdf，stub printToPdf）**

在 `tests/core/integration-v1.test.ts` 末尾 `describe` 内追加：

```ts
  it('doc md -> odt via engine queue', async () => {
    const src = join(tmp, 'd2.md')
    writeFileSync(src, '# Hi\n\nbody\n')
    const { queue } = createEngine({}, ROOT)
    queue.add(src, 'md', [{ targetExt: 'odt' }])
    await queue.idle()
    expect(queue.all()[0].status).toBe('done')
    expect(existsSync(join(tmp, 'd2.odt'))).toBe(true)
  })

  it('subtitle srt -> vtt via engine queue', async () => {
    const src = join(tmp, 's.srt')
    writeFileSync(src, '1\n00:00:01,000 --> 00:00:02,000\nhi\n\n')
    const { queue } = createEngine({}, ROOT)
    queue.add(src, 'srt', [{ targetExt: 'vtt' }])
    await queue.idle()
    expect(queue.all()[0].status).toBe('done')
    expect(readFileSync(join(tmp, 's.vtt'), 'utf8')).toContain('WEBVTT')
  })

  it('chained md -> pdf via queue with stub printToPdf', async () => {
    const src = join(tmp, 'c.md')
    writeFileSync(src, '# Chain\n\nbody\n')
    // stub printToPdf：把"html"读回写一个假 pdf，验证链式两步贯通
    const stubPrint = async (htmlPath: string) => {
      const html = readFileSync(htmlPath, 'utf8')
      return Buffer.from(`%PDF-1.4 stub; html-len=${html.length}`)
    }
    const { queue } = createEngine({}, ROOT, stubPrint)
    queue.add(src, 'md', [{ targetExt: 'pdf' }])
    await queue.idle()
    expect(queue.all()[0].status).toBe('done')
    const pdf = readFileSync(join(tmp, 'c.pdf'), 'utf8')
    expect(pdf).toContain('%PDF-1.4 stub')
    expect(pdf).toContain('html-len=')  // 证明 html 中间步真的跑过
  })
```

- [ ] **Step 2: Run integration tests**

Run: `npx vitest run tests/core/integration-v1.test.ts`
Expected: PASS（含 3 个新用例）。

- [ ] **Step 3: 扩 bench 样本**

在 `scripts/bench.ts` 的样本定义区追加（参照既有条目结构；若变量名不同，按实际样本数组追加对象）：

```ts
// 文档链式 + 字幕 + ico 回归样本（追加进既有 samples 数组）
{ name: 'md->odt', src: sampleMd, target: 'odt' },
{ name: 'md->pdf(chained)', src: sampleMd, target: 'pdf' },
{ name: 'srt->vtt', src: sampleSrt, target: 'vtt' },
{ name: 'png->ico', src: samplePng, target: 'ico' },
```

> 若 bench.ts 内无 `sampleMd/sampleSrt/samplePng` 生成逻辑，先在 setup 段补：写一份 `# bench\n\n正文` 的 .md、一份示例 .srt、用 sharp 生成一张 64×64 png。具体位置按既有 `samples`/`setup` 结构对齐。

- [ ] **Step 4: Run bench (可选冒烟)**

Run: `npm run bench`
Expected: 跑完无报错；记录 heic/链式/字幕/ico 基线耗时供回归。

- [ ] **Step 5: 写真机冒烟清单**

Create `docs/superpowers/smoke-checklist-format-expansion.md`:

```markdown
# 格式覆盖大扩展 — 真机冒烟清单

实现完成后逐条手测（自动化覆盖不到的部分，主要是真实文件 + Electron printToPdf）。

## pandoc 7 新格式 round-trip
- [ ] md <-> odt（LibreOffice 能打开）
- [ ] md -> pptx（PowerPoint/WPS 能打开，标题在）
- [ ] rst -> html（Python 风格标题层级正确）
- [ ] org -> docx
- [ ] typst -> pdf（链式）+ typst -> html
- [ ] ipynb -> md（代码块保留）
- [ ] asciidoc -> html

## heic 只读源
- [ ] 真实 iPhone .heic 样张 -> png / jpg / webp（色彩正确，无报错）
- [ ] heic -> ico（favicon 可用）

## ico 写出
- [ ] png -> ico 在 Windows 资源管理器显示正确图标
- [ ] jpg -> ico

## 字幕
- [ ] srt -> vtt（WEBVTT 头 + 时间轴）
- [ ] vtt -> ass（[Events]）
- [ ] ass -> srt（回读正常）
- [ ] srt -> sub

## 链式 doc -> PDF（真实 Electron）
- [ ] md -> pdf（printToPdf 真渲染，中文字体正常）
- [ ] docx -> pdf
- [ ] rst -> pdf

## UI
- [ ] 拖入 .heic 文件，目标下拉含 png/jpg/webp/avif/gif/tif/ico
- [ ] 拖入 .srt，目标下拉含 vtt/ass/ssa/sub
- [ ] 拖入 .md，目标下拉含全部 13 文档 + pdf
- [ ] FormatsPanel 展示墙含五域、heic/字幕/新文档都在、副标 v2

## 打包
- [ ] npm run dist:win 成功；安装后 heic 解码随 sharp 包可用（asarUnpack 已含 sharp/@img）
```

- [ ] **Step 6: Run full suite + typecheck 终检**

Run: `npm test && npm run typecheck`
Expected: PASS。

- [ ] **Step 7: Commit**

```bash
git add tests/core/integration-v1.test.ts scripts/bench.ts docs/superpowers/smoke-checklist-format-expansion.md
git commit -m "test: 集成用例(链式md->pdf/字幕/odt) + bench 样本 + 真机冒烟清单"
```

---

## Self-Review

**Spec coverage**（逐节对照 spec）：
- §2① 文档 +7 + `-f/-t`：Task 2 ✓（typst 推断失败已验、plain writer 处理 txt）。
- §2② 字幕：Task 4 ✓。
- §2③ 链式 doc→PDF：Task 5 ✓（13 方向、懒查找、中间文件清理、stub 集成）。
- §2④ heic 只读 + ico 写出 + 共享 helper：Task 3 ✓。
- §3 架构（5 文件改/建 + index 装配）：Task 1/2/3/4/5 ✓。
- §4 同步点（defaults/recommend/FormatsPanel）：Task 6 ✓。
- §5 错误处理（pandoc -f/-t、链式 tmp 清理、heic 友好提示在 READABLE 注释、字幕 codec 兜底）：✓。
- §6 测试（单测/e2e/bench/smoke）：Task 3/4/5/6/7 ✓。
- §7 FormatsPanel 数据驱动走 shared 常量免 IPC：Task 1 + Task 6 ✓。
- §8 实现顺序：Task 1→7 与 spec §8 一致 ✓。

**Placeholder scan**：无 TBD/TODO；每个 code step 含完整代码；命令含预期输出。Step 内一处「若 bench.ts 变量名不同按实际对齐」属合理适配说明（非占位）。

**Type consistency**：
- `readImage` 返回 `{ pipeline: sharp.Sharp; tmpPath?: string }`——Task 3 image-converter 与 image-read.test 一致 ✓。
- `toPngBuffer(inputPath, engines?)` 签名在 IcoConverter 与 image-read 一致 ✓。
- `ChainedConverter(registry)` 构造与 index.ts `new ChainedConverter(r)` 一致 ✓。
- `domainOf` 从 shared 导出、defaults re-export，既有 `from defaults` 导入不破 ✓。
- `Domain` 类型在 shared 定义、defaults re-export `type Domain` ✓。
- `FORMAT_GROUPS` 字段 `{ name, formats }` 在 formats.ts 定义、FormatsPanel 消费一致 ✓。

**Deviation from spec §5**：spec 说「convert 改为带 -f/-t」——本计划落地为 READ_ID/WRITE_ID 双映射表（txt 写出用 plain writer），比 spec 单映射更正确（实测 typst 推断失败 + txt 需 plain），属同一意图的精化，已注明。

**风险残留**：
- 真实 .heic 样本无法在 CI 生成（无 heic 编码器）——ImageConverter 的 heic 解码仅靠 smoke 清单覆盖；单测只验 READABLE 含 heic。可接受。
- bench.ts 样本追加依赖既有结构——Step 3 已注明按实际对齐，执行时读 scripts/bench.ts 确认。
