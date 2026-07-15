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
