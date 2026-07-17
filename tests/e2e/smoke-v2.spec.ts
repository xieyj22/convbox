import { describe, it, expect } from 'vitest'
import { _electron as electron, type Page } from 'playwright'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { mkdtempSync, existsSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import sharp from 'sharp'

const mainJs = fileURLToPath(new URL('../../out/main/index.js', import.meta.url))

type Api = {
  convbox: {
    addTask: (a: string, b: string, c: { targetExt: string }[]) => Promise<void>
    snapshot: () => Array<{ status: string }>
    supportedTargets: (e: string) => Promise<string[]>
  }
}

async function queue(win: Page, path: string, srcExt: string, targetExt: string): Promise<void> {
  await win.evaluate(
    async ({ p, s, t }) => { await (window as unknown as Api).convbox.addTask(p, s, [{ targetExt: t }]) },
    { p: path, s: srcExt, t: targetExt }
  )
}

async function waitForDone(win: Page, iterations = 80): Promise<boolean> {
  for (let i = 0; i < iterations; i++) {
    const snap = await win.evaluate(() => (window as unknown as Api).convbox.snapshot())
    if (snap.length && snap.every((t) => t.status === 'done' || t.status === 'failed' || t.status === 'canceled')) {
      return snap.some((t) => t.status === 'done')
    }
    await win.waitForTimeout(250)
  }
  return false
}

describe('e2e smoke v2（真实 Electron + 真引擎）', () => {
  it('FormatsPanel 数据驱动渲染五域 + 截图', async () => {
    const app = await electron.launch({ args: [mainJs] })
    try {
      const win = await app.firstWindow()
      await win.waitForTimeout(800)
      // 域切换：拖不同源时 supportedTargets 应反映新格式
      const heic = await win.evaluate(() => (window as unknown as Api).convbox.supportedTargets('heic'))
      expect(heic).toContain('jpg'); expect(heic).toContain('ico')
      const srt = await win.evaluate(() => (window as unknown as Api).convbox.supportedTargets('srt'))
      expect(srt.sort()).toEqual(['ass', 'ssa', 'vtt']) // srt 不含自身（不转 srt→srt）
      const md = await win.evaluate(() => (window as unknown as Api).convbox.supportedTargets('md'))
      expect(md).toContain('pdf'); expect(md).toContain('typst'); expect(md).toContain('odt')
      await win.screenshot({ path: join(tmpdir(), 'convbox-smoke-formats.png') })
    } finally {
      await app.close()
    }
  })

  it('md -> pdf（链式 + 真实 Electron printToPDF，非 stub）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-e2e-pdf-'))
    const src = join(dir, 'in.md')
    writeFileSync(src, '# 你好 PDF\n\n这是真实 printToPDF 渲染。\n\n- 中文\n- 字体\n')
    const app = await electron.launch({ args: [mainJs] })
    try {
      const win = await app.firstWindow()
      await win.waitForTimeout(800)
      await queue(win, src, 'md', 'pdf')
      expect(await waitForDone(win, 80)).toBe(true)
      const out = join(dir, 'in.pdf')
      expect(existsSync(out)).toBe(true)
      const head = readFileSync(out, 'utf8').slice(0, 5)
      expect(head).toBe('%PDF-') // 真 PDF，非 stub buffer
    } finally {
      await app.close()
    }
  })

  it('png -> ico（真 IcoConverter，ICO magic）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-e2e-ico-'))
    const src = join(dir, 'in.png')
    await sharp({ create: { width: 32, height: 32, channels: 4, background: '#3366ccff' } }).png().toFile(src)
    const app = await electron.launch({ args: [mainJs] })
    try {
      const win = await app.firstWindow()
      await win.waitForTimeout(800)
      await queue(win, src, 'png', 'ico')
      expect(await waitForDone(win, 40)).toBe(true)
      const out = join(dir, 'in.ico')
      expect(existsSync(out)).toBe(true)
      const buf = readFileSync(out)
      // ICONDIR: reserved=0, type=1(ICO), count=1
      expect(buf.subarray(0, 6)).toEqual(Buffer.from([0, 0, 1, 0, 1, 0]))
    } finally {
      await app.close()
    }
  })

  it('srt -> vtt（真字幕转换，WEBVTT 头）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-e2e-sub-'))
    const src = join(dir, 'in.srt')
    writeFileSync(src, '1\n00:00:01,000 --> 00:00:02,000\n字幕测试\n\n')
    const app = await electron.launch({ args: [mainJs] })
    try {
      const win = await app.firstWindow()
      await win.waitForTimeout(800)
      await queue(win, src, 'srt', 'vtt')
      expect(await waitForDone(win, 40)).toBe(true)
      expect(readFileSync(join(dir, 'in.vtt'), 'utf8')).toContain('WEBVTT')
    } finally {
      await app.close()
    }
  })

  it('md -> odt（新文档格式，pandoc -t odt）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-e2e-odt-'))
    const src = join(dir, 'in.md')
    writeFileSync(src, '# ODT 测试\n\n正文。\n')
    const app = await electron.launch({ args: [mainJs] })
    try {
      const win = await app.firstWindow()
      await win.waitForTimeout(800)
      await queue(win, src, 'md', 'odt')
      expect(await waitForDone(win, 40)).toBe(true)
      const out = join(dir, 'in.odt')
      expect(existsSync(out)).toBe(true)
      // odt 是 zip，PK 头
      expect(readFileSync(out).subarray(0, 2)).toEqual(Buffer.from([0x50, 0x4b]))
    } finally {
      await app.close()
    }
  })
})
