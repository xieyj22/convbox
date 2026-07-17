import { describe, it, expect, beforeAll } from 'vitest'
import sharp from 'sharp'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IcoConverter } from '../../src/core/converters/ico-converter'

const tmp = mkdtempSync(join(tmpdir(), 'convbox-ico-'))
let srcPng: string

beforeAll(async () => {
  srcPng = join(tmp, 'in.png')
  await sharp({ create: { width: 32, height: 32, channels: 4, background: '#3366ccff' } }).png().toFile(srcPng)
})

describe('IcoConverter', () => {
  it('声明所有可读图像源 -> ico', () => {
    const d = new IcoConverter().directions
    expect(d.some(([s, t]) => s === 'png' && t === 'ico')).toBe(true)
    expect(d.some(([s, t]) => s === 'heic' && t === 'ico')).toBe(true)
    expect(d.some(([, t]) => t !== 'ico')).toBe(false)  // 仅 ico 为目标
  })

  it('png -> ico 产出合法 ICO（magic + 嵌入 PNG）', async () => {
    const out = join(tmp, 'out.ico')
    const res = await new IcoConverter().convert(srcPng, 'ico', undefined, out)
    expect(res.outputPath).toBe(out)
    expect(existsSync(out)).toBe(true)
    const buf = readFileSync(out)
    // ICONDIR: reserved=0, type=1(ICO), count=1
    expect(buf.subarray(0, 6)).toEqual(Buffer.from([0, 0, 1, 0, 1, 0]))
    // ICONDIRENTRY 的 imageOffset 字段（entry 字节 12-15 = file 字节 18-21）= 22 (6+16)
    expect(buf.readUInt32LE(18)).toBe(22)
    // payload 从 offset 22 开始应为 PNG magic
    expect(buf.subarray(22, 26)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  })
})
