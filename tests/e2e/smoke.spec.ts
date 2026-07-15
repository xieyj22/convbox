import { describe, it, expect } from 'vitest'
import { _electron as electron } from 'playwright'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import sharp from 'sharp'

const mainJs = fileURLToPath(new URL('../../out/main/index.js', import.meta.url))

describe('e2e smoke', () => {
  it('converts png -> webp through the running app', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-e2e-'))
    const src = join(dir, 'in.png')
    await sharp({ create: { width: 10, height: 10, channels: 3, background: 'red' } })
      .png()
      .toFile(src)

    const app = await electron.launch({ args: [mainJs] })
    try {
      const win = await app.firstWindow()
      await win.waitForTimeout(800)

      // queue a conversion via the exposed preload API
      await win.evaluate(async (p: string) => {
        const api = (
          window as unknown as {
            convbox: {
              addTask: (a: string, b: string, c: { targetExt: string }[]) => Promise<void>
            }
          }
        ).convbox
        await api.addTask(p, 'png', [{ targetExt: 'webp' }])
      }, src)

      // poll snapshot until a task reaches a terminal state
      let done = false
      for (let i = 0; i < 40; i++) {
        const snap = await win.evaluate(() =>
          (
            window as unknown as {
              convbox: { snapshot: () => Array<{ status: string }> }
            }
          ).convbox.snapshot()
        )
        if (snap.some((t) => t.status === 'done')) {
          done = true
          break
        }
        await win.waitForTimeout(250)
      }
      expect(done).toBe(true)
      expect(existsSync(join(dir, 'in.webp'))).toBe(true)
    } finally {
      await app.close()
    }
  })
})
