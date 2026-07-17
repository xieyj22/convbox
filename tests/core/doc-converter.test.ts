import { describe, it, expect, beforeAll } from 'vitest'
import { writeFileSync, mkdtempSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { locateEngines } from '../../src/core/engine-locator'
import { DocConverter } from '../../src/core/converters/doc-converter'

const ROOT = join(__dirname, '..', '..')
let engines: ReturnType<typeof locateEngines>
let tmp: string
let srcMd: string

beforeAll(() => {
  engines = locateEngines(ROOT)
  tmp = mkdtempSync(join(tmpdir(), 'convbox-doc-'))
  srcMd = join(tmp, 'in.md')
  writeFileSync(srcMd, '# 标题\n\n正文段落。\n')
})

describe('DocConverter', () => {
  it('declares doc directions', () => {
    const d = new DocConverter(engines).directions
    expect(d.some(([s, t]) => s === 'md' && t === 'html')).toBe(true)
    expect(d.some(([s, t]) => s === 'md' && t === 'docx')).toBe(true)
  })

  it('converts md -> html', async () => {
    const out = join(tmp, 'out.html')
    await new DocConverter(engines).convert(srcMd, 'html', undefined, out)
    expect(existsSync(out)).toBe(true)
    expect(readFileSync(out, 'utf8')).toContain('标题')
  })

  it('converts md -> docx', async () => {
    const out = join(tmp, 'out.docx')
    await new DocConverter(engines).convert(srcMd, 'docx', undefined, out)
    expect(existsSync(out)).toBe(true)
    expect(readFileSync(out).length).toBeGreaterThan(0)
  })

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
})
