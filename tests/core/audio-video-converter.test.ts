import { describe, it, expect, beforeAll } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { locateEngines } from '../../src/core/engine-locator'
import { AudioVideoConverter } from '../../src/core/converters/audio-video-converter'
import type { VideoParams } from '../../src/core/types'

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

  it('AbortSignal 杀死进行中的 ffmpeg（慢转换提前取消，远早于跑完）', async () => {
    // 20s 720p30 源：libx264 重编码需数秒，确保 800ms 中断抓到转换进行中
    const src = gen('long.mp4', ['-f', 'lavfi', '-i', 'testsrc=duration=20:size=1280x720:rate=30'])
    const controller = new AbortController()
    const out = join(tmp, 'long.mkv')
    const t0 = performance.now()
    const p = new AudioVideoConverter(engines).convert(src, 'mkv', undefined, out, undefined, controller.signal)
    setTimeout(() => controller.abort(), 800)
    await expect(p).rejects.toThrow()
    expect(performance.now() - t0).toBeLessThan(3000) // 远小于完整编码时间，证明被杀
  })

  it('converts mp4 -> mkv with x265 (hevc) encoder', async () => {
    const src = gen('h265.mp4', ['-f', 'lavfi', '-i', 'testsrc=duration=2:size=160x120:rate=10'])
    const out = join(tmp, 'h265.mkv')
    await new AudioVideoConverter(engines).convert(src, 'mkv', { encoder: 'x265' } as VideoParams, out)
    expect(existsSync(out)).toBe(true)
    const r = spawnSync(
      engines.ffprobe,
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name', '-of', 'default=nw=1:nk=1', out],
      { encoding: 'utf8' }
    )
    expect(r.stdout.trim()).toBe('hevc')
  }, 30000)
})
