import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HtmlPdfConverter } from '../../src/core/converters/html-pdf-converter'

describe('HtmlPdfConverter', () => {
  it('declares html/htm -> pdf', () => {
    const c = new HtmlPdfConverter(async () => Buffer.alloc(0))
    expect(c.directions.some(([s, t]) => s === 'html' && t === 'pdf')).toBe(true)
    expect(c.directions.some(([s, t]) => s === 'htm' && t === 'pdf')).toBe(true)
  })

  it('writes the pdf buffer returned by the injected printToPdf', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'convbox-pdf-'))
    const html = join(tmp, 'in.html')
    writeFileSync(html, '<html><body><h1>hi</h1></body></html>')
    const payload = Buffer.from('%PDF-1.4 fake pdf bytes')
    const c = new HtmlPdfConverter(async (p) => {
      expect(p).toBe(html)
      return payload
    })
    const out = join(tmp, 'out.pdf')
    const res = await c.convert(html, 'pdf', undefined, out)
    expect(res.outputPath).toBe(out)
    expect(existsSync(out)).toBe(true)
    expect(readFileSync(out)).toEqual(payload)
  })
})
