import { describe, it, expect, beforeAll } from 'vitest'
import { spawnSync } from 'node:child_process'
import { writeFileSync, mkdtempSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { locateEngines } from '../../src/core/engine-locator'
import { createEngine } from '../../src/core'

const ROOT = join(__dirname, '..', '..')
const engines = locateEngines(ROOT)
let tmp: string

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'convbox-v1-'))
})

describe('integration v1', () => {
  it('video mp4 -> mkv via engine queue', async () => {
    const src = join(tmp, 'v.mp4')
    spawnSync(engines.ffmpeg, ['-y', '-f', 'lavfi', '-i', 'testsrc=duration=2:size=160x120:rate=10', src])
    const { queue } = createEngine({}, ROOT)
    queue.add(src, 'mp4', [{ targetExt: 'mkv' }])
    await queue.idle()
    expect(queue.all()[0].status).toBe('done')
    expect(existsSync(join(tmp, 'v.mkv'))).toBe(true)
  })

  it('doc md -> html via engine queue', async () => {
    const src = join(tmp, 'd.md')
    writeFileSync(src, '# Hi\n\nbody\n')
    const { queue } = createEngine({}, ROOT)
    queue.add(src, 'md', [{ targetExt: 'html' }])
    await queue.idle()
    expect(queue.all()[0].status).toBe('done')
    expect(readFileSync(join(tmp, 'd.html'), 'utf8')).toContain('Hi')
  })

  it('doc md -> odt (新格式) via engine queue', async () => {
    const src = join(tmp, 'd2.md')
    writeFileSync(src, '# Hi\n\nbody\n')
    const { queue } = createEngine({}, ROOT)
    queue.add(src, 'md', [{ targetExt: 'odt' }])
    await queue.idle()
    expect(queue.all()[0].status).toBe('done')
    expect(existsSync(join(tmp, 'd2.odt'))).toBe(true)
  })

  it('subtitle srt -> vtt via engine queue', async () => {
    const src = join(tmp, 's.srt')
    writeFileSync(src, '1\n00:00:01,000 --> 00:00:02,000\nhi\n\n')
    const { queue } = createEngine({}, ROOT)
    queue.add(src, 'srt', [{ targetExt: 'vtt' }])
    await queue.idle()
    expect(queue.all()[0].status).toBe('done')
    expect(readFileSync(join(tmp, 's.vtt'), 'utf8')).toContain('WEBVTT')
  })

  it('chained md -> pdf via queue with stub printToPdf', async () => {
    const src = join(tmp, 'c.md')
    writeFileSync(src, '# Chain\n\nbody\n')
    // stub printToPdf：把 html 读回，写一个嵌了 html 长度的假 pdf，证明链式两步都跑过
    const stubPrint = async (htmlPath: string) => {
      const html = readFileSync(htmlPath, 'utf8')
      return Buffer.from(`%PDF-1.4 stub; html-len=${html.length}`)
    }
    const { queue } = createEngine({}, ROOT, stubPrint)
    queue.add(src, 'md', [{ targetExt: 'pdf' }])
    await queue.idle()
    expect(queue.all()[0].status).toBe('done')
    const pdf = readFileSync(join(tmp, 'c.pdf'), 'utf8')
    expect(pdf).toContain('%PDF-1.4 stub')
    expect(pdf).toContain('html-len=') // html 中间步确实执行
  })
})
