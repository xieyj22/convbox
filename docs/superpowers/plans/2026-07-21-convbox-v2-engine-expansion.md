# ConvBox v2 引擎扩展 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 ConvBox 新增 soffice Office 互转引擎、接线 hevc/av1 编码器、补 pdf→html(poppler)、备 Mac 出包 CI——全部套既有 `Converter` 模式 + TDD。

**Architecture:** 沿用四层(Renderer→Main→Core→Engine)。引擎模型从"全必需"改"必需+可选"：soffice(系统装,缺失降级)、poppler(打包)。新增 `OfficeConverter`/`PdfHtmlConverter` 两个 converter；`shared/formats.ts` 拆出 `OFFICE` 域使 pandoc/soffice 方向零重叠。`VideoParams` 加 `encoder` 接线已内置的 libx265/libaom。Mac 出包只补配置+CI(本机不跑)。

**Tech Stack:** Electron 31 + electron-vite + Vue3 + TS + vitest + Playwright；引擎 ffmpeg/pandoc(已 vendor) + soffice(系统 LibreOffice) + poppler(新 vendor)。

## Global Constraints

- registry 是 last-wins per (src,tgt)——任何两个 converter 方向集合必须零重叠(靠 formats 分域保证,不靠注册顺序)。
- 可选引擎缺失不抛错、相应 converter 不注册(降级),仅必需引擎(ffmpeg/ffprobe/pandoc)缺失才 throw。
- 全 TDD:每个新纯函数/converter 先 RED(模块不存在/行为缺)再 GREEN；spawn 型 converter 用真引擎测(仿 `audio-video-converter.test.ts`)。
- soffice 并发不可靠→OfficeConverter 模块级 mutex 串行所有 soffice 调用。
- hevc/av1 走 `VideoParams.encoder`,**不新增容器扩展名**(装进 mp4/mkv)。
- `vendor/` 全 gitignored；新二进制靠 scripts/ 获取。
- 每个任务结束 `npm test` + `npm run typecheck` 全绿 + 单独 commit。

## File Structure

| 文件 | 责任 | 任务 |
|---|---|---|
| `src/core/engine-locator.ts` | 定位必需+可选引擎 | T1 |
| `src/shared/formats.ts` | 域定义单一来源(加 OFFICE) | T2 |
| `src/core/converters/doc-converter.ts` | pandoc：DOC×DOC + DOC↔OFFICE_PANDOC | T2 |
| `src/core/converters/office-converter.ts` | soffice：OFFICE×OFFICE + OFFICE→pdf(+mutex) | T3 |
| `src/core/index.ts` | registry 装配(条件注册可选 converter) | T1/T3/T5 |
| `src/core/types.ts` | VideoParams.encoder | T4 |
| `src/core/converters/audio-video-converter.ts` | 按 encoder 选 libx264/x265/aom | T4 |
| `src/renderer/src/defaults.ts` | video 默认(含 encoder) | T4 |
| `src/renderer/src/components/ParamPanel.vue` | encoder 下拉 | T4 |
| `src/core/converters/pdf-html-converter.ts` | pdftohtml：pdf→html | T5 |
| `scripts/fetch-poppler.sh` | 拉 poppler 到 vendor/ | T5 |
| `package.json` + `.github/workflows/build-mac.yml` | Mac 出包配置+CI | T6 |
| 各 `tests/...` | TDD 测试 | 各任务 |

**任务依赖**:T1(地基)→T3、T5 依赖它;T2 独立(纯数据/路由);T4 独立;T6 独立。可并行调度 T2/T4/T6。

---

### Task 1: 引擎模型——必需 + 可选

**Files:**
- Modify: `src/core/engine-locator.ts`
- Test: `tests/core/engine-locator.test.ts`

**Interfaces:**
- Produces: `EnginePaths` 新增可选 `soffice?: string`、`pdftohtml?: string`;`locateEngines(baseDir)` 返回它们(在则路径,不在则 undefined,不抛错)。

- [ ] **Step 1: 写失败测试(扩 engine-locator.test.ts)**

在 `tests/core/engine-locator.test.ts` 末尾追加:

```ts
import { mkdirSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('locateEngines 可选引擎', () => {
  it('pdftohtml 缺失时返回 undefined(不抛错)', () => {
    const p = locateEngines(fakeBase()) // fakeBase 不建 poppler-win64
    expect(p.pdftohtml).toBeUndefined()
  })
  it('pdftohtml 存在时返回路径', () => {
    const base = fakeBase()
    mkdirSync(join(base, 'vendor', 'poppler-win64'), { recursive: true })
    writeFileSync(join(base, 'vendor', 'poppler-win64', 'pdftohtml.exe'), 'x')
    const p = locateEngines(base)
    expect(p.pdftohtml).toMatch(/poppler-win64[\\/]+pdftohtml\.exe$/)
  })
  it('soffice 字段存在(系统装则在,不在则 undefined,均不抛错)', () => {
    const p = locateEngines(fakeBase())
    expect('soffice' in p).toBe(true)
  })
})
```

- [ ] **Step 2: 跑测试确认 RED**

Run: `npx vitest run tests/core/engine-locator.test.ts`
Expected: FAIL —— `p.pdftohtml`/`p.soffice` 为 undefined(属性不存在,TS 也报错)。

- [ ] **Step 3: 实现——engine-locator.ts 改必需+可选**

整个替换 `src/core/engine-locator.ts` 内容为:

```ts
import { join } from 'node:path'
import { existsSync } from 'node:fs'

export interface EnginePaths {
  ffmpeg: string
  ffprobe: string
  pandoc: string
  soffice?: string     // 可选:系统装的 LibreOffice(不打包)
  pdftohtml?: string   // 可选:vendor 的 poppler
}

const SOFFICE_CANDIDATES = [
  process.env.CONVBOX_SOFFICE,
  join('C:', 'Program Files', 'LibreOffice', 'program', 'soffice.exe'),
  join('C:', 'Program Files (x86)', 'LibreOffice', 'program', 'soffice.exe')
].filter((p): p is string => !!p)

function findFirst(candidates: string[]): string | undefined {
  return candidates.find((p) => existsSync(p))
}

/**
 * Resolve engines under baseDir/vendor. 必需引擎(ffmpeg/ffprobe/pandoc)缺失抛错;
 * 可选引擎(soffice 系统装 / pdftohtml vendor)缺失返回 undefined,不报错。
 */
export function locateEngines(baseDir: string): EnginePaths {
  const root = join(baseDir, 'vendor')
  const ffmpeg = join(root, 'ffmpeg-win64', 'ffmpeg.exe')
  const ffprobe = join(root, 'ffmpeg-win64', 'ffprobe.exe')
  const pandoc = join(root, 'pandoc-win32', 'pandoc.exe')
  const requiredMissing = [
    ['ffmpeg', ffmpeg],
    ['ffprobe', ffprobe],
    ['pandoc', pandoc]
  ].filter(([, p]) => !existsSync(p))
  if (requiredMissing.length) {
    throw new Error(
      `缺少引擎二进制：${requiredMissing.map(([n]) => n).join('、')}（请运行 scripts/fetch-ffmpeg.sh 并放置 pandoc）`
    )
  }
  const pdftohtml = join(root, 'poppler-win64', 'pdftohtml.exe')
  return {
    ffmpeg,
    ffprobe,
    pandoc,
    soffice: findFirst(SOFFICE_CANDIDATES),
    pdftohtml: existsSync(pdftohtml) ? pdftohtml : undefined
  }
}
```

- [ ] **Step 4: 跑测试确认 GREEN**

Run: `npx vitest run tests/core/engine-locator.test.ts`
Expected: PASS(全部,含原有 2 条)。

- [ ] **Step 5: typecheck + 全量回归**

Run: `npm run typecheck && npm test`
Expected: 干净 + 全绿(EnginePaths 加可选字段不破坏既有消费者,它们只读 ffmpeg/pandoc)。

- [ ] **Step 6: commit**

```bash
git add src/core/engine-locator.ts tests/core/engine-locator.test.ts
git commit -m "feat(core): 引擎模型改必需+可选——soffice/pdftohtml 缺失降级不抛错"
```

---

### Task 2: OFFICE 域拆分 + DocConverter 分工(纯数据/路由,无 soffice)

**Files:**
- Modify: `src/shared/formats.ts`
- Modify: `src/core/converters/doc-converter.ts`
- Modify: `tests/shared/formats.test.ts`
- Modify: `tests/renderer/defaults.test.ts`

**Interfaces:**
- Produces: `OFFICE` 常量、`Domain` 加 `'office'`、`domainOf` 识别 office、`FORMAT_GROUPS` 加 Office 组;`DocConverter` 方向 = `DOC×DOC ∪ DOC↔PANDOC_OFFICE`(PANDOC_OFFICE = OFFICE ∩ pandoc 能读写者 = docx/pptx/odt/rtf)。xlsx/ods/odp/csv 仅 soffice 簇内可达(本任务不接,留 T3)。

**关键不变量(零重叠)**:本任务后 `ChainedConverter`(基于 DOC)自动只声明纯文本→pdf;docx∉DOC 故不再声明 docx→pdf,留给 T3 的 OfficeConverter。

- [ ] **Step 1: 写失败测试——更新 formats.test.ts 期望**

替换 `tests/shared/formats.test.ts` 中这两段:

```ts
// 原"DOC 含 7 个新格式"改为:
it('DOC 含纯文本格式,不含已迁出的 Office 原生', () => {
  for (const f of ['rst', 'org', 'typst', 'ipynb', 'asciidoc', 'md', 'html', 'txt', 'latex', 'epub']) {
    expect((DOC as readonly string[]).includes(f)).toBe(true)
  }
  expect((DOC as readonly string[]).includes('docx')).toBe(false)
  expect((DOC as readonly string[]).includes('odt')).toBe(false)
})
it('OFFICE 含原生 Office 簇(含新 xlsx/ods/odp/csv)', () => {
  for (const f of ['docx', 'pptx', 'odt', 'rtf', 'xlsx', 'ods', 'odp', 'csv']) {
    expect((OFFICE as readonly string[]).includes(f)).toBe(true)
  }
})
```

`domainOf` 测试段追加:
```ts
it('识别 office 域', () => {
  expect(domainOf('docx')).toBe('office')
  expect(domainOf('xlsx')).toBe('office')
  expect(domainOf('pptx')).toBe('office')
})
```

`FORMAT_GROUPS` 测试改为 6 个域:
```ts
it('含六个域标签(加 Office)', () => {
  expect(FORMAT_GROUPS.map((g) => g.name)).toEqual(['图片', '视频', '音频', '文档', 'Office', '字幕'])
})
```

并在顶部 import 加 `OFFICE`:
```ts
import { IMAGE, VIDEO, AUDIO, DOC, OFFICE, SUBTITLE, domainOf, FORMAT_GROUPS } from '../../src/shared/formats'
```

再更新 `tests/renderer/defaults.test.ts`:把 `expect(domainOf('odt')).toBe('doc')` 改为 `expect(domainOf('odt')).toBe('office')`;并加 `expect(defaultParams('docx')).toBeUndefined()`(Office 域无默认参数,走 ParamPanel)。

- [ ] **Step 2: 跑测试确认 RED**

Run: `npx vitest run tests/shared/formats.test.ts tests/renderer/defaults.test.ts`
Expected: FAIL —— OFFICE 未导出、domainOf('docx') 非 'office'、FORMAT_GROUPS 仍 5 个。

- [ ] **Step 3: 实现——formats.ts 加 OFFICE 域**

编辑 `src/shared/formats.ts`:

```ts
// DOC 移除 docx/pptx/odt/rtf(迁往 OFFICE),保留纯文本类
export const DOC = [
  'md', 'html', 'epub', 'txt', 'latex', 'rst', 'org', 'typst', 'ipynb', 'asciidoc'
] as const
// 原生 Office 簇:soffice 接管互转 + →pdf;pandoc 仅能读写前 4 个(docx/pptx/odt/rtf)做文本桥
export const OFFICE = ['docx', 'pptx', 'odt', 'rtf', 'xlsx', 'ods', 'odp', 'csv'] as const

export type Domain = 'image' | 'video' | 'audio' | 'doc' | 'office' | 'subtitle' | null

export function domainOf(ext: string): Domain {
  const e = norm(ext)
  if ((IMAGE as readonly string[]).includes(e)) return 'image'
  if ((VIDEO as readonly string[]).includes(e)) return 'video'
  if ((AUDIO as readonly string[]).includes(e)) return 'audio'
  if ((OFFICE as readonly string[]).includes(e)) return 'office'
  if ((DOC as readonly string[]).includes(e)) return 'doc'
  if ((SUBTITLE as readonly string[]).includes(e)) return 'subtitle'
  return null
}

export const FORMAT_GROUPS: Array<{ name: string; formats: readonly string[] }> = [
  { name: '图片', formats: IMAGE },
  { name: '视频', formats: VIDEO },
  { name: '音频', formats: AUDIO },
  { name: '文档', formats: DOC },
  { name: 'Office', formats: OFFICE },
  { name: '字幕', formats: SUBTITLE }
]
```
(IMAGE/VIDEO/AUDIO/SUBTITLE/norm 定义保持不变。)

- [ ] **Step 4: 实现——DocConverter 方向改 DOC×DOC ∪ DOC↔PANDOC_OFFICE**

编辑 `src/core/converters/doc-converter.ts`,import 与 buildDirections 改为:

```ts
import { DOC, OFFICE } from '../../shared/formats'
// ...
// pandoc 能读写的 Office 子集(由 READ_ID 决定)= docx/pptx/odt/rtf
const PANDOC_OFFICE = (OFFICE as readonly string[]).filter((e) => READ_ID[e])

function buildDirections(): Array<[string, string]> {
  const docs = DOC as readonly string[]
  const dirs: Array<[string, string]> = []
  for (const s of docs) for (const t of docs) if (s !== t) dirs.push([s, t])      // 纯文本互转
  for (const s of docs) for (const t of PANDOC_OFFICE) dirs.push([s, t])          // 纯文本 -> Office
  for (const s of PANDOC_OFFICE) for (const t of docs) dirs.push([s, t])          // Office -> 纯文本
  return dirs
}
```
(READ_ID/WRITE_ID 表保持不变——docx/pptx/odt/rtf 仍在其中,pandoc 跨簇桥可用。)

- [ ] **Step 5: 跑测试确认 GREEN**

Run: `npx vitest run tests/shared/formats.test.ts tests/renderer/defaults.test.ts tests/core/doc-converter.test.ts`
Expected: PASS。

- [ ] **Step 6: typecheck + 全量回归 + bench 确认零破坏**

Run: `npm run typecheck && npm test && npm run bench 2>&1 | tail -5`
Expected: typecheck 干净;单测全绿;bench 无新失败。**注意**:此任务把 docx/pptx/odt/rtf 移出 DOC 但 OfficeConverter 尚未加入(T3),故 docx↔pptx 等原生 Office 方向暂无路由——bench 方向数会**下降**(纯文本↔Office 桥仍由 DocConverter 提供,md→docx 等不丢),属预期;T3 加 OfficeConverter 后方向数回升。ChainedConverter 现只声明纯文本→pdf。

- [ ] **Step 7: commit**

```bash
git add src/shared/formats.ts src/core/converters/doc-converter.ts tests/shared/formats.test.ts tests/renderer/defaults.test.ts
git commit -m "refactor(core): 拆 OFFICE 域,DocConverter 让出原生 Office 互转(零重叠预备 soffice)"
```

---

### Task 3: OfficeConverter(soffice)+ mutex + 注册

**Files:**
- Create: `src/core/converters/office-converter.ts`
- Modify: `src/core/index.ts`(条件注册)
- Test: `tests/core/office-converter.test.ts`

**Interfaces:**
- Consumes: `OFFICE`(T2)、`abortOnSignal`(`src/core/abort.ts`)、`engines.soffice`(T1)。
- Produces: `OfficeConverter`(constructor 取 `soffice: string`),directions = `OFFICE×OFFICE ∪ OFFICE→{pdf}`;导出 `withLock<T>(fn:()=>Promise<T>):Promise<T>`(模块级串行)。

- [ ] **Step 1: 写失败测试——office-converter.test.ts**

```ts
import { describe, describe.skip, it, expect, beforeAll } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { locateEngines } from '../../src/core/engine-locator'
import { OfficeConverter, withLock } from '../../src/core/converters/office-converter'
import { ConverterRegistry } from '../../src/core/converter-registry'
import { DocConverter } from '../../src/core/converters/doc-converter'

const ROOT = join(__dirname, '..', '..')
let SOFFICE: string | undefined
let PANDOC: string
let tmp: string

beforeAll(() => {
  const e = locateEngines(ROOT)
  SOFFICE = e.soffice
  PANDOC = e.pandoc
  tmp = mkdtempSync(join(tmpdir(), 'convbox-office-'))
})

// 用 pandoc 造 docx/odt fixture(无需 Office)
function genDocx(name: string): string {
  const md = join(tmp, name + '.md')
  writeFileSync(md, '# Title\n\nHello Office fixture.\n')
  const out = join(tmp, name + '.docx')
  const r = spawnSync(PANDOC, [md, '-o', out], { encoding: 'utf8' })
  if (r.status !== 0 || !existsSync(out)) throw new Error('docx fixture gen failed: ' + r.stderr)
  return out
}

describe('withLock', () => {
  it('并发调用串行(最大并发=1)', async () => {
    let active = 0
    let max = 0
    const fn = async (): Promise<void> => {
      active++
      max = Math.max(max, active)
      await new Promise((r) => setTimeout(r, 15))
      active--
    }
    await Promise.all([withLock(fn), withLock(fn), withLock(fn)])
    expect(max).toBe(1)
  })
})

const suite = SOFFICE ? describe : describe.skip
suite('OfficeConverter (真 soffice)', () => {
  it('directions 覆盖 OFFICE×OFFICE + OFFICE->pdf', () => {
    const c = new OfficeConverter(SOFFICE!)
    expect(c.directions.some(([s, t]) => s === 'docx' && t === 'pptx')).toBe(true)
    expect(c.directions.some(([s, t]) => s === 'xlsx' && t === 'csv')).toBe(true)
    expect(c.directions.some(([s, t]) => s === 'docx' && t === 'pdf')).toBe(true)
    expect(c.directions.some(([s, t]) => s === 'docx' && t === 'md')).toBe(false) // 文本桥归 pandoc
  })

  it('docx -> pdf 产出真 PDF', async () => {
    const src = genDocx('a')
    const out = join(tmp, 'a.pdf')
    await new OfficeConverter(SOFFICE!).convert(src, 'pdf', undefined, out)
    expect(existsSync(out)).toBe(true)
    expect(readFileSync(out, 'utf8').slice(0, 5)).toBe('%PDF-')
  }, 60000)

  it('docx -> odt 产出 OpenDocument(zip)', async () => {
    const src = genDocx('b')
    const out = join(tmp, 'b.odt')
    await new OfficeConverter(SOFFICE!).convert(src, 'odt', undefined, out)
    expect(existsSync(out)).toBe(true)
    expect(readFileSync(out).slice(0, 2).toString('latin1')).toBe('PK') // zip magic
  }, 60000)

  it('partition: registry 里 docx->pptx 命中 OfficeConverter,docx->md 命中 DocConverter', () => {
    const r = new ConverterRegistry()
    r.register(new DocConverter(locateEngines(ROOT)))
    r.register(new OfficeConverter(SOFFICE!))
    expect(r.lookup('docx', 'pptx')).toBeInstanceOf(OfficeConverter)
    expect(r.lookup('docx', 'md')).toBeInstanceOf(DocConverter)
    expect(r.lookup('md', 'docx')).toBeInstanceOf(DocConverter)
  })
})
```

- [ ] **Step 2: 跑测试确认 RED**

Run: `npx vitest run tests/core/office-converter.test.ts`
Expected: FAIL —— `office-converter` 模块不存在。

- [ ] **Step 3: 实现——office-converter.ts**

创建 `src/core/converters/office-converter.ts`:

```ts
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { OFFICE } from '../../shared/formats'
import { abortOnSignal } from '../abort'
import type { Converter, ConversionResult } from '../types'

function buildDirections(): Array<[string, string]> {
  const office = OFFICE as readonly string[]
  const dirs: Array<[string, string]> = []
  for (const s of office) for (const t of office) if (s !== t) dirs.push([s, t]) // OFFICE 互转
  for (const s of office) dirs.push([s, 'pdf'])                                  // OFFICE -> pdf
  return dirs
}

// 模块级 mutex:LibreOffice headless 并发不可靠(单例/profile 锁),所有 soffice 调用串行。
let chain: Promise<unknown> = Promise.resolve()
export function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn)
  chain = run.then(
    () => undefined,
    () => undefined
  )
  return run as Promise<T>
}

/**
 * soffice(LibreOffice headless)接管原生 Office 簇互转 + 簇 -> pdf。
 * 每次 convert 用独立 UserInstallation profile 避免共享锁;产出 <basename>.<tgt> 后移到 outputPath。
 */
export class OfficeConverter implements Converter {
  readonly directions = buildDirections()
  constructor(private soffice: string) {}

  async convert(
    inputPath: string,
    targetExt: string,
    _params: unknown,
    outputPath: string,
    _onProgress?: (fraction: number) => void,
    signal?: AbortSignal
  ): Promise<ConversionResult> {
    const tgt = targetExt.replace(/^\./, '').toLowerCase()
    return withLock(() => this.runOnce(inputPath, tgt, outputPath, signal))
  }

  private runOnce(
    inputPath: string,
    tgt: string,
    outputPath: string,
    signal?: AbortSignal
  ): Promise<ConversionResult> {
    const tmp = mkdtempSync(join(tmpdir(), 'convbox-lo-'))
    const profile = pathToFileURL(join(tmp, 'profile')).toString()
    const produced = join(tmp, basename(inputPath, extname(inputPath)) + '.' + tgt)
    return new Promise<ConversionResult>((resolve, reject) => {
      const args = [
        '--headless',
        '--norestore',
        `-env:UserInstallation=${profile}`,
        '--convert-to',
        tgt,
        '--outdir',
        tmp,
        inputPath
      ]
      const p = spawn(this.soffice, args)
      abortOnSignal(p, signal) // 取消即杀进程(Bug①)
      let stderr = ''
      p.stderr.on('data', (d) => (stderr += d))
      p.on('error', reject)
      p.on('close', (code) => {
        try {
          if (code !== 0) throw new Error(`soffice 失败 (code ${code})：${stderr.slice(-500)}`)
          if (!existsSync(produced)) throw new Error(`soffice 未产出预期文件：${produced}`)
          renameSync(produced, outputPath)
          resolve({ outputPath })
        } catch (e) {
          reject(e)
        } finally {
          rmSync(tmp, { recursive: true, force: true })
        }
      })
    })
  }
}
```

- [ ] **Step 4: 注册——core/index.ts 条件注册 OfficeConverter**

编辑 `src/core/index.ts`,import 区加:
```ts
import { OfficeConverter } from './converters/office-converter'
```
在 `createRegistry` 内、`r.register(new IcoConverter(engines))` 之后加:
```ts
  if (engines.soffice) r.register(new OfficeConverter(engines.soffice))
```
(OfficeConverter 方向与 ChainedConverter 无重叠——T2 已使 docx∉DOC,Chained 不再声明 docx→pdf。注册位置安全。)

- [ ] **Step 5: 跑测试确认 GREEN**

Run: `npx vitest run tests/core/office-converter.test.ts`
Expected: PASS(withLock 串行 + 真 soffice 的 docx→pdf/docx→odt/partition 全过;若 xlsx→csv 因 filter 需显式参数失败,见 Step 6 注)。

- [ ] **Step 6: typecheck + 全量 + bench**

Run: `npm run typecheck && npm test && npm run bench 2>&1 | tail -8`
Expected: typecheck 干净;单测全绿;bench 现在枚举到 OFFICE×OFFICE + OFFICE→pdf 方向并成功(soffice 在本机)。若个别方向(如 csv/xlsx filter)失败,在 `runOnce` 加 `FILTER_ID: Record<string,string>` 映射把 `--convert-to <ext>` 换成 `--convert-to <ext>:<filter>`(实测后补,如 csv 用 `csv:Text - txt - csv (StarCalc)`)。filter 兜底属本任务收口。

- [ ] **Step 7: commit**

```bash
git add src/core/converters/office-converter.ts src/core/index.ts tests/core/office-converter.test.ts
git commit -m "feat(core): OfficeConverter——soffice 接管原生 Office 互转 + 簇->pdf(mutex 串行)"
```

---

### Task 4: hevc/av1 编码器接线(独立)

**Files:**
- Modify: `src/core/types.ts`
- Modify: `src/core/converters/audio-video-converter.ts`
- Modify: `src/renderer/src/defaults.ts`
- Modify: `src/renderer/src/components/ParamPanel.vue`
- Test: `tests/core/audio-video-converter.test.ts`(扩)

**Interfaces:**
- Produces: `VideoParams.encoder?: 'x264'|'x265'|'av1'`(默认 x264);converter 非 webm 分支按 encoder 选 libx264/libx265/libaom-av1。

- [ ] **Step 1: 写失败测试——扩 audio-video-converter.test.ts**

在 `tests/core/audio-video-converter.test.ts` 的 describe 内追加(顶部 import 已有 spawnSync,补 import type):
```ts
import type { VideoParams } from '../../src/core/types'
```
```ts
it('converts mp4 -> mkv with x265 (hevc) encoder', async () => {
  const src = gen('h265.mp4', ['-f', 'lavfi', '-i', 'testsrc=duration=2:size=160x120:rate=10'])
  const out = join(tmp, 'h265.mkv')
  await new AudioVideoConverter(engines).convert(src, 'mkv', { encoder: 'x265' } as VideoParams, out)
  expect(existsSync(out)).toBe(true)
  const r = spawnSync(
    engines.ffprobe,
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name', '-of', 'default=nw=1:nk=1', out],
    { encoding: 'utf8' }
  )
  expect(r.stdout.trim()).toBe('hevc')
}, 30000)
```

- [ ] **Step 2: 跑测试确认 RED**

Run: `npx vitest run tests/core/audio-video-converter.test.ts`
Expected: FAIL —— `encoder` 属性在 VideoParams 不存在,且产出仍为 h264(codec_name=h264 ≠ hevc)。

- [ ] **Step 3: 实现——types.ts 加 encoder**

编辑 `src/core/types.ts` 的 `VideoParams`:
```ts
export interface VideoParams {
  encoder?: 'x264' | 'x265' | 'av1'  // 默认 x264;hevc/av1 用已内置的 libx265/libaom(慢)
  crf?: number         // 0-51 constant quality (libx264/x265);av1 0-63
  resolution?: number  // target width in px (height auto-kept)
  audioBitrate?: string // e.g. '128k'
  preset?: string      // x264/x265 预设 ultrafast→veryslow;默认 medium
}
```

- [ ] **Step 4: 实现——audio-video-converter.ts 非 webm 分支按 encoder 选码器**

编辑 `src/core/converters/audio-video-converter.ts`,把 `if (isVideo) { ... } else {` 内非 webm 的 `else` 分支替换为:
```ts
      } else {
        const vp = (params ?? {}) as VideoParams
        const enc = vp.encoder ?? 'x264'
        if (enc === 'av1') {
          args.push('-c:v', 'libaom-av1', '-crf', String(vp.crf ?? 35), '-b:v', '0')
        } else {
          args.push('-c:v', enc === 'x265' ? 'libx265' : 'libx264')
          if (vp.preset) args.push('-preset', vp.preset)
          if (vp.crf !== undefined) args.push('-crf', String(vp.crf))
        }
        if (vp.resolution) args.push('-vf', `scale=${vp.resolution}:-2`)
        args.push('-c:a', 'aac')
        if (vp.audioBitrate) args.push('-b:a', vp.audioBitrate)
      }
```
(webm 分支保持原样:vpx-vp9 + opus。)

- [ ] **Step 5: 实现——ParamPanel.vue 加 encoder 下拉 + defaults 同步**

`src/renderer/src/components/ParamPanel.vue`:script 内加 `const encoder = ref<'x264'|'x265'|'av1'>('x264')`;`buildParams()` 的 video case 返回里加 `encoder: encoder.value`;template 的 `v-else-if="domain === 'video'"` 块内加:
```html
      <label class="row">编码器
        <select v-model="encoder">
          <option value="x264">H.264 (x264 · 默认)</option>
          <option value="x265">H.265 (x265 · 更高压缩)</option>
          <option value="av1">AV1 (libaom · 慢)</option>
        </select>
      </label>
```
`src/renderer/src/defaults.ts`:video case 仍返回 `{ crf: 23, preset: 'medium', audioBitrate: '128k' }`(不带 encoder → converter 默认 x264)。`defaults.test.ts` 现有 video 断言不变(默认无 encoder 字段),保持 GREEN。

- [ ] **Step 6: 跑测试确认 GREEN**

Run: `npx vitest run tests/core/audio-video-converter.test.ts tests/renderer/defaults.test.ts`
Expected: PASS(x265 测过 + hevc 断言;defaults 不变)。

- [ ] **Step 7: typecheck + 全量**

Run: `npm run typecheck && npm test`
Expected: 干净 + 全绿。

- [ ] **Step 8: commit**

```bash
git add src/core/types.ts src/core/converters/audio-video-converter.ts src/renderer/src/defaults.ts src/renderer/src/components/ParamPanel.vue tests/core/audio-video-converter.test.ts
git commit -m "feat(video): 接线 hevc/av1 编码器(VideoParams.encoder,用已内置 libx265/libaom)"
```

---

### Task 5: PdfHtmlConverter + poppler 获取

**Files:**
- Create: `scripts/fetch-poppler.sh`
- Create: `src/core/converters/pdf-html-converter.ts`
- Modify: `src/core/index.ts`(条件注册)
- Test: `tests/core/pdf-html-converter.test.ts`
- `.gitignore` 加 `vendor/poppler-win64/`(若未含)

**Interfaces:**
- Consumes: `engines.pdftohtml`(T1)、`abortOnSignal`。
- Produces: `PdfHtmlConverter`(constructor 取 `pdftohtml: string`),directions=`[[pdf,html]]`。

- [ ] **Step 1: 获取 poppler——写 fetch-poppler.sh 并跑**

创建 `scripts/fetch-poppler.sh`:
```bash
#!/usr/bin/env bash
# 下载 poppler-windows(pdftohtml.exe + 依赖 dll)到 vendor/poppler-win64/
# 走 gh-proxy 镜像避开 GitHub 直连(沿用 ffmpeg 镜像坑经验)
set -e
MIRROR="${MIRROR:-https://gh-proxy.com/https://github.com/oschwartz10612/poppler-windows/releases/download}"
VER="${POPPLER_VER:-24.08.0-0}"
URL="$MIRROR/v$VER/Release-$VER.zip"
TMP="$(mktemp -d)"
mkdir -p vendor/poppler-win64
echo "==> $URL"
curl -L --fail -o "$TMP/poppler.zip" "$URL"
unzip -o "$TMP/poppler.zip" -d "$TMP/ex" >/dev/null
# release 解压为 poppler-<ver>/Library/bin/*.exe+dll;整目录拷贝(运行时依赖同目录 dll)
BIN_DIR="$(find "$TMP/ex" -type d -name bin | head -1)"
cp "$BIN_DIR"/* vendor/poppler-win64/
rm -rf "$TMP"
test -f vendor/poppler-win64/pdftohtml.exe && echo "OK: vendor/poppler-win64/pdftohtml.exe" || { echo "FAIL: 未找到 pdftohtml.exe,检查 release 布局"; exit 1; }
```

Run: `MIRROR=https://gh-proxy.com/https://github.com/oschwartz10612/poppler-windows/releases/download bash scripts/fetch-poppler.sh`
Expected: `OK: vendor/poppler-win64/pdftohtml.exe`。若 release 布局/版本号变化导致失败,调整脚本里 `VER` 或 `BIN_DIR` 查找逻辑(实测后定)。校验可跑:`vendor/poppler-win64/pdftohtml.exe -v 2>&1 | head -2`。

确认 `.gitignore` 含 vendor(已有 `vendor/` 规则;若无,加 `vendor/poppler-win64/`)。

- [ ] **Step 2: 写失败测试——pdf-html-converter.test.ts**

```ts
import { describe, describe.skip, it, expect, beforeAll } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { locateEngines } from '../../src/core/engine-locator'
import { PdfHtmlConverter } from '../../src/core/converters/pdf-html-converter'

const ROOT = join(__dirname, '..', '..')
let PDFTOHTML: string | undefined
let SOFFICE: string | undefined
let tmp: string

beforeAll(() => {
  const e = locateEngines(ROOT)
  PDFTOHTML = e.pdftohtml
  SOFFICE = e.soffice
  tmp = mkdtempSync(join(tmpdir(), 'convbox-pdf2html-'))
})

// 用 soffice 造一个真 pdf fixture(无需 Electron/网络)
function genPdf(name: string): string {
  const txt = join(tmp, name + '.txt')
  writeFileSync(txt, 'Hello PDF to HTML fixture.\n')
  const profile = pathToFileURL(join(tmp, 'lo-prof-' + name)).toString()
  const r = spawnSync(SOFFICE!, ['--headless', '--norestore', `-env:UserInstallation=${profile}`, '--convert-to', 'pdf', '--outdir', tmp, txt], { encoding: 'utf8' })
  const out = join(tmp, name + '.pdf')
  if (r.status !== 0 || !existsSync(out)) throw new Error('pdf fixture gen failed: ' + r.stderr)
  return out
}

const suite = PDFTOHTML && SOFFICE ? describe : describe.skip
suite('PdfHtmlConverter (真 pdftohtml)', () => {
  it('pdf -> html 产出 HTML', async () => {
    const src = genPdf('a')
    const out = join(tmp, 'a.html')
    await new PdfHtmlConverter(PDFTOHTML!).convert(src, 'html', undefined, out)
    expect(existsSync(out)).toBe(true)
    const body = readFileSync(out, 'utf8').toLowerCase()
    expect(body).toContain('<html')
  }, 60000)
})
```

- [ ] **Step 3: 跑测试确认 RED**

Run: `npx vitest run tests/core/pdf-html-converter.test.ts`
Expected: FAIL —— `pdf-html-converter` 模块不存在。

- [ ] **Step 4: 实现——pdf-html-converter.ts**

创建 `src/core/converters/pdf-html-converter.ts`:
```ts
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { abortOnSignal } from '../abort'
import type { Converter, ConversionResult } from '../types'

/**
 * pdf -> html,用 poppler 的 pdftohtml(-s 单文件 / -i 不抽图,聚焦文本)。
 * 产出 <prefix>.html 移到 outputPath;有损提取(pdftohtml 输出较朴素)。
 */
export class PdfHtmlConverter implements Converter {
  readonly directions: ReadonlyArray<readonly [string, string]> = [['pdf', 'html']]
  constructor(private pdftohtml: string) {}

  async convert(
    inputPath: string,
    _targetExt: string,
    _params: unknown,
    outputPath: string,
    _onProgress?: (fraction: number) => void,
    signal?: AbortSignal
  ): Promise<ConversionResult> {
    const tmp = mkdtempSync(join(tmpdir(), 'convbox-pdf-'))
    const prefix = join(tmp, 'out')
    const produced = join(tmp, 'out.html')
    return new Promise<ConversionResult>((resolve, reject) => {
      const p = spawn(this.pdftohtml, ['-s', '-i', inputPath, prefix])
      abortOnSignal(p, signal)
      let stderr = ''
      p.stderr.on('data', (d) => (stderr += d))
      p.on('error', reject)
      p.on('close', (code) => {
        try {
          if (code !== 0) throw new Error(`pdftohtml 失败 (code ${code})：${stderr.slice(-500)}`)
          if (!existsSync(produced)) throw new Error(`pdftohtml 未产出 HTML：${produced}`)
          renameSync(produced, outputPath)
          resolve({ outputPath })
        } catch (e) {
          reject(e)
        } finally {
          rmSync(tmp, { recursive: true, force: true })
        }
      })
    })
  }
}
```

- [ ] **Step 5: 注册——core/index.ts 条件注册 PdfHtmlConverter**

`src/core/index.ts` import 区加:
```ts
import { PdfHtmlConverter } from './converters/pdf-html-converter'
```
`createRegistry` 内 `return r` 之前加:
```ts
  if (engines.pdftohtml) r.register(new PdfHtmlConverter(engines.pdftohtml))
```

- [ ] **Step 6: 跑测试确认 GREEN**

Run: `npx vitest run tests/core/pdf-html-converter.test.ts`
Expected: PASS。若输出非 `<html`(pdftohtml flags 行为差异),调整 Step 4 的 flags(如改 `-c` 复杂布局或去 `-i`)——实测后定,属本任务收口。

- [ ] **Step 7: typecheck + 全量 + bench**

Run: `npm run typecheck && npm test && npm run bench 2>&1 | tail -6`
Expected: 干净 + 全绿;bench 现枚举到 pdf→html 方向并成功。

- [ ] **Step 8: commit**

```bash
git add scripts/fetch-poppler.sh src/core/converters/pdf-html-converter.ts src/core/index.ts tests/core/pdf-html-converter.test.ts .gitignore
git commit -m "feat(core): PdfHtmlConverter——poppler pdftohtml 补 pdf->html(可选引擎,缺失降级)"
```

---

### Task 6: Mac dmg 出包配置 + CI(只备不跑)

**Files:**
- Modify: `package.json`(mac 块细化)
- Create: `.github/workflows/build-mac.yml`
- Modify: `README.md`(Mac 出包说明)

**Interfaces:** 无代码接口;产出 electron-builder mac 配置 + macOS CI workflow。

- [ ] **Step 1: 细化 package.json 的 mac 块**

把 `package.json` 的 `"mac": { ... }` 替换为:
```json
    "mac": {
      "target": [
        { "target": "dmg", "arch": ["x64", "arm64"] },
        { "target": "zip", "arch": ["x64", "arm64"] }
      ],
      "category": "public.app-category.utilities",
      "hardenedRuntime": true,
      "identity": null,
      "extraResources": [
        {
          "from": "vendor",
          "to": "vendor",
          "filter": ["**/*", "!**.zip"]
        }
      ]
    }
```
(`identity: null` = ad-hoc 签名,免 Apple Dev ID;用户后续可换正式身份做 notarize。extraResources 重复声明是 electron-builder 允许的——mac/win 各自需要 vendor 引擎;若验证报重复,改为顶层单一 extraResources 并移除 win 块内的。)

- [ ] **Step 2: 写 GitHub Actions macOS workflow**

创建 `.github/workflows/build-mac.yml`:
```yaml
name: build-mac
on:
  workflow_dispatch:
  push:
    tags: ['v*']
jobs:
  mac:
    runs-on: macos-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
      - name: Install deps (npmmirror)
        run: npm install --registry=https://registry.npmmirror.com
      - name: Fetch mac engines (ffmpeg/pandoc/poppler)
        run: |
          set -e
          mkdir -p vendor/ffmpeg-mac64 vendor/poppler-mac64
          # ffmpeg/ffprobe mac: 淘宝镜像 ffmpeg-static 的 darwin 二进制
          curl -L --fail -o vendor/ffmpeg-mac64/ffmpeg https://registry.npmmirror.com/-/binary/ffmpeg-static/b6.1.1/ffmpeg-darwin-x64
          curl -L --fail -o vendor/ffmpeg-mac64/ffprobe https://registry.npmmirror.com/-/binary/ffmpeg-static/b6.1.1/ffprobe-darwin-x64
          chmod +x vendor/ffmpeg-mac64/ffmpeg vendor/ffmpeg-mac64/ffprobe
          # pandoc mac: GitHub release(经 gh-proxy 镜像)
          curl -L --fail -o /tmp/pandoc.zip https://gh-proxy.com/https://github.com/jgm/pandoc/releases/download/3.10.1/pandoc-3.10.1-x86_64-macOS.zip
          unzip -o /tmp/pandoc.zip -d /tmp/pandoc-ex >/dev/null
          mkdir -p vendor/pandoc-mac && cp /tmp/pandoc-ex/pandoc-*/bin/pandoc vendor/pandoc-mac/pandoc && chmod +x vendor/pandoc-mac/pandoc
          # poppler mac: brew(brew 预装于 macos runner)
          brew install poppler
          cp "$(brew --prefix poppler)/bin/pdftohtml" vendor/poppler-mac64/pdftohtml
      - name: Build
        run: npm run build
      - name: Package (dmg+zip)
        run: npx electron-builder --mac
        env:
          ELECTRON_BUILDER_BINARIES_MIRROR: https://registry.npmmirror.com/-/binary/electron-builder-binaries/
      - uses: actions/upload-artifact@v4
        with:
          name: ConvBox-mac
          path: |
            release/*.dmg
            release/*-mac*.zip
```
(mac 引擎获取为已知缺口——Windows 本机无法验证 mac 二进制路径,上述 fetch 命令为 best-effort,CI 首跑时按报错微调版本号/路径。**更根本的缺口**:`src/core/engine-locator.ts` 当前硬编码 `ffmpeg-win64/ffmpeg.exe` 等 Win 路径,mac 构建需 `locateEngines` 按 `process.platform` 选 `ffmpeg-mac64/ffmpeg` 等——这属于"让 mac 真正能跑"的后续工作,**超出本 plan 的"只备不跑"范围**(spec §2.5 已声明),作为已知 follow-up 记入 README 与 memory,不在本计划实现。)

- [ ] **Step 3: 验证配置可解析(本机能做的最大限度)**

Run: `node -e "JSON.parse(require('fs').readFileSync('package.json','utf8')); console.log('package.json OK')"` && `node -e "const yaml=require('fs').readFileSync('.github/workflows/build-mac.yml','utf8'); console.log('workflow bytes:', yaml.length)"`
Expected: `package.json OK` + workflow 字节数(确认文件写入)。Mac 真实出包无法在 Windows 验证——spec §2.5 已声明。

- [ ] **Step 4: README 补 Mac 出包说明**

在 `README.md` 加一节:
```markdown
## macOS 出包

macOS dmg/zip 由 GitHub Actions(`.github/workflows/build-mac.yml`,macos-latest runner)产出,Windows 开发机无法本地构建。首次 CI 跑需补 mac 版引擎(ffmpeg/pandoc/poppler)获取脚本。当前 mac 包为 ad-hoc 签名(`identity: null`),分发前建议用 Apple Developer ID 签名 + notarize。
```

- [ ] **Step 5: typecheck + 全量(确保 package.json 改动不破构建)**

Run: `npm run typecheck && npm test && npm run build 2>&1 | tail -3`
Expected: 干净 + 全绿 + build 成功(Windows 仍出 win 包,mac 配置不影响 win 构建)。

- [ ] **Step 6: commit**

```bash
git add package.json .github/workflows/build-mac.yml README.md
git commit -m "build(mac): 细化 electron-builder mac 配置(dmg+zip/ad-hoc)+ GitHub Actions macOS workflow"
```

---

## 全局收口(所有任务完成后)

- [ ] **跑完整验证**:`npm run typecheck && npm test && npm run test:e2e && npm run bench`
- [ ] **e2e 补 Office/pdf→html 真机冒烟**(可选,本机已装 LO+poppler):在 `tests/e2e/smoke-v2.spec.ts` 加 docx→pdf(soffice)与 pdf→html(pdftohtml)各一条,沿用真 Electron + 真引擎模式。
- [ ] **更新 README**:Office 互转需系统装 LibreOffice(缺失则 Office 方向灰显);pdf→html 有损;hevc/av1 可选编码器。
- [ ] **更新 memory**:`convbox-file-converter.md` 记 v2 引擎扩展完成状态(承接 commit 链)。
