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
})
