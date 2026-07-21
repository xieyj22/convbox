import { describe, it, expect, beforeAll } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { locateEngines } from '../../src/core/engine-locator'
import { OfficeConverter, withLock } from '../../src/core/converters/office-converter'
import { ConverterRegistry } from '../../src/core/converter-registry'
import { DocConverter } from '../../src/core/converters/doc-converter'

const ROOT = join(__dirname, '..', '..')
// 必须在模块顶层解析:suite 的 describe/describe.skip 判定在 import 时执行,
// 早于 beforeAll,故 SOFFICE 要同步可用。
const ENGINES = locateEngines(ROOT)
const SOFFICE = ENGINES.soffice
const PANDOC = ENGINES.pandoc
let tmp: string

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'convbox-office-'))
})

// 用 pandoc 造 docx fixture(无需 Office)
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
  it('directions = 同模块内互转 + 簇内->pdf(跨模块如 docx->pptx 不支持)', () => {
    const c = new OfficeConverter(SOFFICE!)
    // 同模块内(Writer/Impress/Calc)
    expect(c.directions.some(([s, t]) => s === 'docx' && t === 'odt')).toBe(true)
    expect(c.directions.some(([s, t]) => s === 'pptx' && t === 'odp')).toBe(true)
    expect(c.directions.some(([s, t]) => s === 'xlsx' && t === 'csv')).toBe(true)
    // 簇内 -> pdf
    expect(c.directions.some(([s, t]) => s === 'docx' && t === 'pdf')).toBe(true)
    expect(c.directions.some(([s, t]) => s === 'xlsx' && t === 'pdf')).toBe(true)
    // 跨模块无滤镜(LO 报 no export filter);文本桥归 pandoc
    expect(c.directions.some(([s, t]) => s === 'docx' && t === 'pptx')).toBe(false)
    expect(c.directions.some(([s, t]) => s === 'docx' && t === 'md')).toBe(false)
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

  it('docx -> rtf 同模块(Writer)产出真 RTF', async () => {
    const src = genDocx('c')
    const out = join(tmp, 'c.rtf')
    await new OfficeConverter(SOFFICE!).convert(src, 'rtf', undefined, out)
    expect(existsSync(out)).toBe(true)
    expect(readFileSync(out, 'utf8').slice(0, 6)).toBe('{\\rtf1') // RTF magic
  }, 60000)

  it('partition: registry 里 docx->odt 命中 OfficeConverter,docx->md / md->docx 命中 DocConverter', () => {
    const r = new ConverterRegistry()
    r.register(new DocConverter(locateEngines(ROOT)))
    r.register(new OfficeConverter(SOFFICE!))
    expect(r.lookup('docx', 'odt')).toBeInstanceOf(OfficeConverter)
    expect(r.lookup('docx', 'pdf')).toBeInstanceOf(OfficeConverter)
    expect(r.lookup('docx', 'md')).toBeInstanceOf(DocConverter)
    expect(r.lookup('md', 'docx')).toBeInstanceOf(DocConverter)
  })
})
