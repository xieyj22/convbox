import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { _electron as electron, type ElectronApplication, type Page } from 'playwright'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'

const mainJs = fileURLToPath(new URL('../../out/main/index.js', import.meta.url))

describe('FolderReviewModal 实机点按（真 Electron）', () => {
  let app: ElectronApplication
  let win: Page
  let folder: string

  beforeAll(async () => {
    // 临时夹具：14 个 png + 2 个 jpg（混合类型 → 文件夹审阅弹窗）
    folder = mkdtempSync(join(tmpdir(), 'convbox-review-'))
    for (let i = 0; i < 14; i++) writeFileSync(join(folder, `p${String(i).padStart(2, '0')}.png`), 'x')
    writeFileSync(join(folder, 'a.jpg'), 'x')
    writeFileSync(join(folder, 'b.jpg'), 'x')

    app = await electron.launch({ args: [mainJs] })
    win = await app.firstWindow()
    await win.waitForTimeout(800)

    // 主进程 patch dialog.showOpenDialog：点"选择文件夹"时直接返回我们的临时文件夹（非侵入）
    await app.evaluate(({ dialog }, dir: string) => {
      ;(dialog as unknown as { showOpenDialog: (...a: unknown[]) => Promise<unknown> }).showOpenDialog =
        async () => ({ canceled: false, filePaths: [dir] })
    }, folder)
  }, 60_000)

  afterAll(async () => {
    await app?.close()
    if (folder) rmSync(folder, { recursive: true, force: true })
  })

  async function bulkCounts(): Promise<Record<string, number>> {
    const texts = await win.locator('.bulk-ext').allTextContents()
    const out: Record<string, number> = {}
    for (const t of texts) {
      const m = t.match(/([a-z0-9]+)\((\d+)\)/)
      if (m) out[m[1]] = Number(m[2])
    }
    return out
  }

  async function openModal(): Promise<void> {
    await win.locator('.dropzone').click()
    await win.getByRole('button', { name: '选择文件夹' }).click()
    // 等 bulk 条渲染出来（load() 异步：listFiles + supportedTargets）
    await win.locator('.bulk-ext').first().waitFor({ state: 'visible', timeout: 10_000 })
  }

  it('初始：png(14) / jpg(2) 反映已勾选数（首次加载全选）', async () => {
    await openModal()
    const c = await bulkCounts()
    expect(c.png).toBe(14)
    expect(c.jpg).toBe(2)
  })

  it('取消勾选一个 png → png(14) 实时变为 png(13)，jpg 不动', async () => {
    // 取消勾选第一个 png 行（初始全选，点击即取消）
    const firstPngRow = win.locator('.row', { has: win.locator('.name', { hasText: 'p00.png' }) })
    await firstPngRow.locator('input[type=checkbox]').click()
    await win.waitForTimeout(150)
    const c = await bulkCounts()
    expect(c.png).toBe(13)
    expect(c.jpg).toBe(2)
  })

  it('再取消一个 png → png(12)，连续实时更新', async () => {
    const row = win.locator('.row', { has: win.locator('.name', { hasText: 'p01.png' }) })
    await row.locator('input[type=checkbox]').click()
    await win.waitForTimeout(150)
    const c = await bulkCounts()
    expect(c.png).toBe(12)
  })

  it('把两个 jpg 全部取消 → jpg(0) 且该类型"应用"按钮置灰', async () => {
    for (const n of ['a.jpg', 'b.jpg']) {
      const row = win.locator('.row', { has: win.locator('.name', { hasText: n }) })
      await row.locator('input[type=checkbox]').click()
      await win.waitForTimeout(120)
    }
    const c = await bulkCounts()
    expect(c.jpg).toBe(0)
    // jpg 对应的"应用"按钮应 disabled（png 仍可点）——用 evaluate 读 disabled，避免依赖 web-first matcher
    const jpgApply = win.locator('.bulk-item', { hasText: 'jpg(0)' }).locator('button', { hasText: '应用' })
    const jpgDisabled = await jpgApply.evaluate((el) => (el as HTMLButtonElement).disabled)
    expect(jpgDisabled).toBe(true)
    const pngApply = win.locator('.bulk-item', { hasText: 'png(12)' }).locator('button', { hasText: '应用' })
    const pngDisabled = await pngApply.evaluate((el) => (el as HTMLButtonElement).disabled)
    expect(pngDisabled).toBe(false)
  })

  it('重新勾选回一个 png → png(12) 变 png(13)，双向实时', async () => {
    const row = win.locator('.row', { has: win.locator('.name', { hasText: 'p01.png' }) })
    await row.locator('input[type=checkbox]').click()
    await win.waitForTimeout(150)
    const c = await bulkCounts()
    expect(c.png).toBe(13)
  })

  it('截图取证', async () => {
    await win.screenshot({ path: fileURLToPath(new URL('../../verify-folder-review.png', import.meta.url)) })
    // 基本断言：截图动作本身不抛错即视为通过
    expect(true).toBe(true)
  })
})
