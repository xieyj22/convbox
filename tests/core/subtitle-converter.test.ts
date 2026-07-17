import { describe, it, expect, beforeAll } from 'vitest'
import { writeFileSync, mkdtempSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { locateEngines } from '../../src/core/engine-locator'
import { SubtitleConverter } from '../../src/core/converters/subtitle-converter'

const ROOT = join(__dirname, '..', '..')
const engines = locateEngines(ROOT)
const tmp = mkdtempSync(join(tmpdir(), 'convbox-sub-'))
let srcSrt: string

beforeAll(() => {
  srcSrt = join(tmp, 'in.srt')
  writeFileSync(srcSrt, '1\n00:00:01,000 --> 00:00:03,000\n你好字幕\n\n')
})

describe('SubtitleConverter', () => {
  it('声明字幕互转方向', () => {
    const d = new SubtitleConverter(engines).directions
    expect(d.some(([s, t]) => s === 'srt' && t === 'vtt')).toBe(true)
    expect(d.some(([s, t]) => s === 'vtt' && t === 'ass')).toBe(true)
    expect(d.some(([s, t]) => s === 'srt' && t === 'srt')).toBe(false) // 不含同源
  })

  it('srt -> vtt 产出 WEBVTT 头', async () => {
    const out = join(tmp, 'out.vtt')
    await new SubtitleConverter(engines).convert(srcSrt, 'vtt', undefined, out)
    expect(existsSync(out)).toBe(true)
    expect(readFileSync(out, 'utf8')).toContain('WEBVTT')
    expect(readFileSync(out, 'utf8')).toContain('你好字幕')
  })

  it('srt -> ass 产出 [Events]', async () => {
    const out = join(tmp, 'out.ass')
    await new SubtitleConverter(engines).convert(srcSrt, 'ass', undefined, out)
    expect(readFileSync(out, 'utf8')).toContain('[Events]')
  })
})
