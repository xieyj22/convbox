import { describe, it, expect } from 'vitest'
import { _electron as electron, type Page } from 'playwright'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { mkdtempSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import sharp from 'sharp'

const mainJs = fileURLToPath(new URL('../../out/main/index.js', import.meta.url))
const ffmpeg = fileURLToPath(new URL('../../vendor/ffmpeg-win64/ffmpeg.exe', import.meta.url))

type Api = { convbox: { addTask: (a: string, b: string, c: { targetExt: string }[]) => Promise<void>; snapshot: () => Array<{ status: string }> } }

async function queue(win: Page, path: string, srcExt: string, targetExt: string): Promise<void> {
  await win.evaluate(
    async ({ p, s, t }) => {
      await (window as unknown as Api).convbox.addTask(p, s, [{ targetExt: t }])
    },
    { p: path, s: srcExt, t: targetExt }
  )
}

async function waitForDone(win: Page, iterations = 60): Promise<boolean> {
  for (let i = 0; i < iterations; i++) {
    const snap = await win.evaluate(() => (window as unknown as Api).convbox.snapshot())
    if (snap.some((t) => t.status === 'done')) return true
    await win.waitForTimeout(250)
  }
  return false
}

describe('e2e smoke', () => {
  it('converts png -> webp through the running app', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-e2e-img-'))
    const src = join(dir, 'in.png')
    await sharp({ create: { width: 10, height: 10, channels: 3, background: 'red' } }).png().toFile(src)

    const app = await electron.launch({ args: [mainJs] })
    try {
      const win = await app.firstWindow()
      await win.waitForTimeout(800)
      await queue(win, src, 'png', 'webp')
      expect(await waitForDone(win, 40)).toBe(true)
      expect(existsSync(join(dir, 'in.webp'))).toBe(true)
    } finally {
      await app.close()
    }
  })

  it('converts wav -> mp3 through the running app', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-e2e-av-'))
    const src = join(dir, 'in.wav')
    spawnSync(ffmpeg, ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', src])

    const app = await electron.launch({ args: [mainJs] })
    try {
      const win = await app.firstWindow()
      await win.waitForTimeout(800)
      await queue(win, src, 'wav', 'mp3')
      expect(await waitForDone(win, 60)).toBe(true)
      expect(existsSync(join(dir, 'in.mp3'))).toBe(true)
    } finally {
      await app.close()
    }
  })

  it('converts md -> html through the running app', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-e2e-doc-'))
    const src = join(dir, 'in.md')
    writeFileSync(src, '# 你好\n\n正文\n')

    const app = await electron.launch({ args: [mainJs] })
    try {
      const win = await app.firstWindow()
      await win.waitForTimeout(800)
      await queue(win, src, 'md', 'html')
      expect(await waitForDone(win, 40)).toBe(true)
      expect(existsSync(join(dir, 'in.html'))).toBe(true)
    } finally {
      await app.close()
    }
  })
})
