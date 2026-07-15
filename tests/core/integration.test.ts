import { describe, it, expect, beforeAll } from 'vitest'
import sharp from 'sharp'
import { createEngine } from '../../src/core'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('core integration (image)', () => {
  let src: string
  let outDir: string

  beforeAll(async () => {
    outDir = mkdtempSync(join(tmpdir(), 'convbox-int-'))
    src = join(outDir, 'in.png')
    await sharp({ create: { width: 16, height: 16, channels: 3, background: 'blue' } }).png().toFile(src)
  })

  it('converts png -> webp + avif end to end', async () => {
    const { queue } = createEngine({ outDir })
    queue.add(src, 'png', [{ targetExt: 'webp' }, { targetExt: 'avif' }])
    await queue.idle()
    const t = queue.all()[0]
    expect(t.status).toBe('done')
    expect(t.outputs).toHaveLength(2)
    expect(await sharp(t.outputs[0]).metadata()).toMatchObject({ format: 'webp' })
    // sharp reports AVIF under the HEIF container (format: 'heif'); verify a valid .avif + size instead
    expect(t.outputs[1]).toMatch(/\.avif$/)
    expect(await sharp(t.outputs[1]).metadata()).toMatchObject({ width: 16 })
  })
})
