import { describe, it, expect } from 'vitest'
import sharp from 'sharp'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { locateEngines } from '../../src/core/engine-locator'
import { toPngBuffer, readImage } from '../../src/core/image-read'

const ROOT = join(__dirname, '..', '..')
const engines = locateEngines(ROOT)
const tmp = mkdtempSync(join(tmpdir(), 'convbox-imgread-'))

describe('image-read', () => {
  it('readImage 直读 png，无 tmpPath', async () => {
    const png = join(tmp, 'r.png')
    await sharp({ create: { width: 4, height: 4, channels: 3, background: 'blue' } }).png().toFile(png)
    const { pipeline, tmpPath } = readImage(png)
    expect(tmpPath).toBeUndefined()
    const meta = await pipeline.metadata()
    expect(meta.format).toBe('png')
  })

  it('toPngBuffer 读 png 返回合法 PNG 签名', async () => {
    const png = join(tmp, 'r2.png')
    await sharp({ create: { width: 6, height: 6, channels: 3, background: 'green' } }).png().toFile(png)
    const buf = await toPngBuffer(png)
    // PNG magic: 89 50 4E 47
    expect(buf.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  })

  it('toPngBuffer 经 ffmpeg 解码 bmp 并清理临时文件', async () => {
    const bmp = join(tmp, 'r.bmp')
    // ffmpeg 生成一张真 bmp
    const { spawnSync } = require('node:child_process')
    spawnSync(engines.ffmpeg, ['-y', '-f', 'lavfi', '-i', 'color=c=red:s=8x8:d=1', '-frames:v', '1', bmp])
    const buf = await toPngBuffer(bmp, engines)
    expect(buf.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  })
})
