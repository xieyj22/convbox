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
})
