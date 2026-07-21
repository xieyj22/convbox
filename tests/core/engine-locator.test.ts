import { describe, it, expect } from 'vitest'
import { locateEngines } from '../../src/core/engine-locator'
import { existsSync, mkdirSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function fakeBase(): string {
  const base = mkdtempSync(join(tmpdir(), 'convbox-loc-'))
  mkdirSync(join(base, 'vendor', 'ffmpeg-win64'), { recursive: true })
  mkdirSync(join(base, 'vendor', 'pandoc-win32'), { recursive: true })
  writeFileSync(join(base, 'vendor', 'ffmpeg-win64', 'ffmpeg.exe'), 'x')
  writeFileSync(join(base, 'vendor', 'ffmpeg-win64', 'ffprobe.exe'), 'x')
  writeFileSync(join(base, 'vendor', 'pandoc-win32', 'pandoc.exe'), 'x')
  return base
}

describe('locateEngines', () => {
  it('resolves all three engines under base/', () => {
    const p = locateEngines(fakeBase())
    expect(p.ffmpeg).toMatch(/ffmpeg-win64[\\/]+ffmpeg\.exe$/)
    expect(p.ffprobe).toMatch(/ffmpeg-win64[\\/]+ffprobe\.exe$/)
    expect(p.pandoc).toMatch(/pandoc-win32[\\/]+pandoc\.exe$/)
    expect(existsSync(p.ffmpeg)).toBe(true)
  })

  it('throws a friendly Chinese error when ffmpeg missing', () => {
    const base = mkdtempSync(join(tmpdir(), 'convbox-empty-'))
    expect(() => locateEngines(base)).toThrow(/ffmpeg/)
  })
})

describe('locateEngines 可选引擎', () => {
  it('pdftohtml 缺失时返回 undefined(不抛错)', () => {
    const p = locateEngines(fakeBase()) // fakeBase 不建 poppler-win64
    expect(p.pdftohtml).toBeUndefined()
  })
  it('pdftohtml 存在时返回路径', () => {
    const base = fakeBase()
    mkdirSync(join(base, 'vendor', 'poppler-win64'), { recursive: true })
    writeFileSync(join(base, 'vendor', 'poppler-win64', 'pdftohtml.exe'), 'x')
    const p = locateEngines(base)
    expect(p.pdftohtml).toMatch(/poppler-win64[\\/]+pdftohtml\.exe$/)
  })
  it('soffice 字段存在(系统装则在,不在则 undefined,均不抛错)', () => {
    const p = locateEngines(fakeBase())
    expect('soffice' in p).toBe(true)
  })
  it('CONVBOX_SOFFICE 正路径喂入即命中(锁 findFirst 解析)', () => {
    const f = join(fakeBase(), 'fake-soffice.exe')
    writeFileSync(f, 'x')
    const prev = process.env.CONVBOX_SOFFICE
    process.env.CONVBOX_SOFFICE = f
    try {
      // CONVBOX_SOFFICE 每次 locateEngines 调用现读(支持运行时覆盖);此测锁 findFirst 解析。
      const p = locateEngines(fakeBase())
      expect(p.soffice).toBe(f)
    } finally {
      if (prev === undefined) delete process.env.CONVBOX_SOFFICE
      else process.env.CONVBOX_SOFFICE = prev
    }
  })
})
