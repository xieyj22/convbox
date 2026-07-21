import { describe, it, expect, beforeAll } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { locateEngines } from '../../src/core/engine-locator'
import { PdfHtmlConverter } from '../../src/core/converters/pdf-html-converter'

const ROOT = join(__dirname, '..', '..')
// 顶层解析:suite 的 describe/describe.skip 判定在 import 时执行,早于 beforeAll。
const ENGINES = locateEngines(ROOT)
const PDFTOHTML = ENGINES.pdftohtml
const SOFFICE = ENGINES.soffice
let tmp: string

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'convbox-pdf2html-'))
})

// 用 soffice 造一个真 pdf fixture(无需 Electron/网络)
function genPdf(name: string): string {
  const txt = join(tmp, name + '.txt')
  writeFileSync(txt, 'Hello PDF to HTML fixture.\nSecond line.\n')
  const profile = pathToFileURL(join(tmp, 'lo-prof-' + name)).toString()
  const r = spawnSync(SOFFICE!, ['--headless', '--norestore', `-env:UserInstallation=${profile}`, '--convert-to', 'pdf', '--outdir', tmp, txt], { encoding: 'utf8' })
  const out = join(tmp, name + '.pdf')
  if (r.status !== 0 || !existsSync(out)) throw new Error('pdf fixture gen failed: ' + r.stderr)
  return out
}

const suite = PDFTOHTML && SOFFICE ? describe : describe.skip
suite('PdfHtmlConverter (真 pdftohtml)', () => {
  it('pdf -> html 产出含文本的 HTML', async () => {
    const src = genPdf('a')
    const out = join(tmp, 'a.html')
    await new PdfHtmlConverter(PDFTOHTML!).convert(src, 'html', undefined, out)
    expect(existsSync(out)).toBe(true)
    const body = readFileSync(out, 'utf8').toLowerCase()
    expect(body).toContain('<html')
    expect(body).toContain('hello pdf to html fixture')
  }, 60000)
})
