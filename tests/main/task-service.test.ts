import { describe, it, expect, beforeAll } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { createEngine } from '../../src/core'
import * as svc from '../../src/main/task-service'

beforeAll(() => {
  const e = createEngine()
  svc.initEngine(e.registry, e.queue)
})

describe('task-service', () => {
  it('lists targets across domains', () => {
    expect(svc.supportedTargets('png')).toEqual(expect.arrayContaining(['webp', 'avif']))
    expect(svc.supportedTargets('mp4')).toEqual(expect.arrayContaining(['mkv', 'mp3']))
    expect(svc.supportedTargets('md')).toEqual(expect.arrayContaining(['html', 'docx']))
  })

  it('addTask converts a real png through the engine', async () => {
    const outDir = mkdtempSync(join(tmpdir(), 'convbox-svc-'))
    const src = join(outDir, 'in.png')
    await sharp({ create: { width: 4, height: 4, channels: 3, background: 'red' } }).png().toFile(src)
    const id = svc.addTask(src, 'png', [{ targetExt: 'webp' }])

    for (let i = 0; i < 40; i++) {
      const t = svc.snapshot().find((x) => x.id === id)
      if (t && (t.status === 'done' || t.status === 'failed')) break
      await new Promise((r) => setTimeout(r, 25))
    }
    const t = svc.snapshot().find((x) => x.id === id)!
    expect(t.status).toBe('done')
  })
})
