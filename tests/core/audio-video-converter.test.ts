import { describe, it, expect, beforeAll } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { locateEngines } from '../../src/core/engine-locator'
import { AudioVideoConverter } from '../../src/core/converters/audio-video-converter'

const ROOT = join(__dirname, '..', '..')
let engines: ReturnType<typeof locateEngines>
let tmp: string

beforeAll(() => {
  engines = locateEngines(ROOT) // requires vendor/ binaries present
  tmp = mkdtempSync(join(tmpdir(), 'convbox-av-'))
})

function gen(name: string, args: string[]): string {
  const out = join(tmp, name)
  const r = spawnSync(engines.ffmpeg, ['-y', ...args, out], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error('fixture gen failed: ' + r.stderr)
  return out
}

describe('AudioVideoConverter', () => {
  it('declares video and audio directions', () => {
    const c = new AudioVideoConverter(engines)
    const d = c.directions
    expect(d.some(([s, t]) => s === 'mp4' && t === 'mkv')).toBe(true)
    expect(d.some(([s, t]) => s === 'mp4' && t === 'mp3')).toBe(true)
    expect(d.some(([s, t]) => s === 'wav' && t === 'mp3')).toBe(true)
    expect(d.some(([s, t]) => ['mp3', 'wav', 'm4a', 'flac'].includes(s) && ['mp4', 'mkv', 'mov', 'avi', 'ts'].includes(t))).toBe(false) // no audio→video
  })

  it('converts mp4 -> mkv (re-encode) and reports progress', async () => {
    const src = gen('src.mp4', ['-f', 'lavfi', '-i', 'testsrc=duration=2:size=160x120:rate=10'])
    const out = join(tmp, 'out.mkv')
    let last = 0
    const res = await new AudioVideoConverter(engines).convert(src, 'mkv', undefined, out, (f) => {
      last = Math.max(last, f)
    })
    expect(res.outputPath).toBe(out)
    expect(existsSync(out)).toBe(true)
    expect(last).toBeGreaterThan(0)
  })

  it('extracts audio mp4 -> mp3', async () => {
    const src = gen('a.mp4', [
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-f', 'lavfi', '-i', 'testsrc=duration=2:size=120x80:rate=10'
    ])
    const out = join(tmp, 'a.mp3')
    await new AudioVideoConverter(engines).convert(src, 'mp3', undefined, out)
    expect(existsSync(out)).toBe(true)
  })

  it('converts wav -> ogg (codec inferred by extension)', async () => {
    const src = gen('s.wav', ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=2'])
    const out = join(tmp, 's.ogg')
    await new AudioVideoConverter(engines).convert(src, 'ogg', undefined, out)
    expect(existsSync(out)).toBe(true)
  })

  it('converts mp4 -> webm (vp9+opus)', async () => {
    const src = gen('w.mp4', [
      '-f', 'lavfi', '-i', 'testsrc=duration=2:size=160x120:rate=10',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-shortest'
    ])
    const out = join(tmp, 'w.webm')
    await new AudioVideoConverter(engines).convert(src, 'webm', undefined, out)
    expect(existsSync(out)).toBe(true)
  })
})
