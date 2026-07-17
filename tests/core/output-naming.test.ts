import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { computeOutputPath } from '../../src/core/output-naming'

describe('computeOutputPath', () => {
  it('uses source dir + target ext when no conflict', () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-'))
    expect(computeOutputPath(join(dir, 'photo.bmp'), 'png')).toBe(join(dir, 'photo.png'))
  })

  it('appends _1 on name conflict', () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-'))
    writeFileSync(join(dir, 'photo.png'), 'x')
    expect(computeOutputPath(join(dir, 'photo.bmp'), 'png')).toBe(join(dir, 'photo_1.png'))
  })

  it('increments until a free name is found', () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-'))
    writeFileSync(join(dir, 'photo.png'), 'x')
    writeFileSync(join(dir, 'photo_1.png'), 'x')
    expect(computeOutputPath(join(dir, 'photo.bmp'), 'png')).toBe(join(dir, 'photo_2.png'))
  })

  it('overwrites when overwrite option is set', () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-'))
    writeFileSync(join(dir, 'photo.png'), 'x')
    expect(computeOutputPath(join(dir, 'photo.bmp'), 'png', { overwrite: true })).toBe(join(dir, 'photo.png'))
  })

  it('respects explicit outDir', () => {
    const src = mkdtempSync(join(tmpdir(), 'convbox-src-'))
    const out = mkdtempSync(join(tmpdir(), 'convbox-out-'))
    expect(computeOutputPath(join(src, 'a.bmp'), 'png', { outDir: out })).toBe(join(out, 'a.png'))
  })

  it('lowercases and strips leading dot from target ext', () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-'))
    expect(computeOutputPath(join(dir, 'photo.bmp'), 'PNG')).toBe(join(dir, 'photo.png'))
    expect(computeOutputPath(join(dir, 'photo.bmp'), '.PNG')).toBe(join(dir, 'photo.png'))
  })

  it('isReserved: 跳过被预留的路径，选下一后缀', () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-res-'))
    const reserved = new Set<string>([join(dir, 'photo.jpg'), join(dir, 'photo_1.jpg')])
    expect(computeOutputPath(join(dir, 'photo.png'), 'jpg', { isReserved: (p) => reserved.has(p) }))
      .toBe(join(dir, 'photo_2.jpg'))
  })

  it('isReserved: overwrite=true 时忽略预留（用户显式覆盖）', () => {
    const dir = mkdtempSync(join(tmpdir(), 'convbox-res2-'))
    expect(computeOutputPath(join(dir, 'photo.png'), 'jpg', { overwrite: true, isReserved: () => true }))
      .toBe(join(dir, 'photo.jpg'))
  })
})
