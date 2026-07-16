import { describe, it, expect, beforeAll } from 'vitest'
import { _electron as electron, type Page } from 'playwright'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'

const mainJs = fileURLToPath(new URL('../../out/main/index.js', import.meta.url))

interface FileEntry { name: string }
interface Api {
  convbox: {
    listFiles: (f: string, recursive: boolean) => Promise<FileEntry[]>
    classifyPaths: (p: string[]) => Promise<{ files: string[]; folders: string[] }>
  }
}

async function listFiles(win: Page, folder: string, recursive: boolean): Promise<FileEntry[]> {
  return win.evaluate(
    async ({ f, r }) => (window as unknown as Api).convbox.listFiles(f, r),
    { f: folder, r: recursive }
  )
}

describe('folder list IPC (real electron)', () => {
  let folder: string
  beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), 'convbox-e2e-fl-'))
    writeFileSync(join(folder, 'a.png'), 'x')
    writeFileSync(join(folder, 'b.md'), 'y')
    mkdirSync(join(folder, 'sub'))
    writeFileSync(join(folder, 'sub', 'c.jpg'), 'z')
  })

  it('listFiles flat 与 recursive', async () => {
    const app = await electron.launch({ args: [mainJs] })
    try {
      const win = await app.firstWindow()
      await win.waitForTimeout(800)
      const flat = await listFiles(win, folder, false)
      const rec = await listFiles(win, folder, true)
      expect(flat.map((e) => e.name).sort()).toEqual(['a.png', 'b.md'])
      expect(rec.map((e) => e.name).sort()).toEqual(['a.png', 'b.md', 'c.jpg'])
    } finally {
      await app.close()
    }
  })

  it('classifyPaths 拆分文件/文件夹', async () => {
    const app = await electron.launch({ args: [mainJs] })
    try {
      const win = await app.firstWindow()
      await win.waitForTimeout(800)
      const r = await win.evaluate(
        async (p) => (window as unknown as Api).convbox.classifyPaths(p),
        [join(folder, 'a.png'), join(folder, 'sub')]
      )
      expect(r.files).toEqual([join(folder, 'a.png')])
      expect(r.folders).toEqual([join(folder, 'sub')])
    } finally {
      await app.close()
    }
  })
})
