import { describe, it, expect, beforeAll } from 'vitest'
import sharp from 'sharp'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ImageConverter } from '../../src/core/converters/image-converter'

const tmp = mkdtempSync(join(tmpdir(), 'convbox-img-'))
let srcPng: string
let srcSvg: string

beforeAll(async () => {
  srcPng = join(tmp, 'src.png')
  await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } })
    .png().toFile(srcPng)
  srcSvg = join(tmp, 'src.svg')
  writeFileSync(
    srcSvg,
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48"><rect width="100%" height="100%" fill="#e53935"/></svg>'
  )
})

describe('ImageConverter', () => {
  it('converts png -> webp', async () => {
    const out = join(tmp, 'out.webp')
    const res = await new ImageConverter().convert(srcPng, 'webp', undefined, out)
    expect(res.outputPath).toBe(out)
    expect(await sharp(out).metadata()).toMatchObject({ format: 'webp', width: 8 })
  })

  it('applies scale param', async () => {
    const out = join(tmp, 'half.png')
    await new ImageConverter().convert(srcPng, 'png', { scale: 0.5 }, out)
    expect(await sharp(out).metadata()).toMatchObject({ width: 4 })
  })

  it('applies quality param for jpeg', async () => {
    const out = join(tmp, 'q.jpg')
    await new ImageConverter().convert(srcPng, 'jpg', { quality: 10 }, out)
    expect(await sharp(out).metadata()).toMatchObject({ format: 'jpeg' })
  })

  it('declares bmp as a readable source but not a writable target', () => {
    const dirs = new ImageConverter().directions
    expect(dirs.some(([s]) => s === 'bmp')).toBe(true)
    expect(dirs.some(([, t]) => t === 'bmp')).toBe(false)
  })

  it('rasterizes svg -> png', async () => {
    const out = join(tmp, 'from-svg.png')
    await new ImageConverter().convert(srcSvg, 'png', undefined, out)
    expect(await sharp(out).metadata()).toMatchObject({ format: 'png', width: 64 })
  })

  it('declares svg as a readable source but not a writable target', () => {
    const dirs = new ImageConverter().directions
    expect(dirs.some(([s]) => s === 'svg')).toBe(true)
    expect(dirs.some(([, t]) => t === 'svg')).toBe(false)
  })
})
