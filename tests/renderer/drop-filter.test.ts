import { describe, it, expect, vi } from 'vitest'
import { filterSupportedFiles, uniqueExts, hasMixedExts } from '../../src/renderer/src/drop-filter'

describe('filterSupportedFiles', () => {
  it('queries supportedTargets once per unique ext, not once per file', async () => {
    const query = vi.fn(async (ext: string): Promise<string[]> => {
      if (ext === 'png') return ['jpg', 'webp']
      return [] // mp4 在此 fake 中"不支持"
    })
    const files = [
      { path: 'a.png', ext: 'png' },
      { path: 'b.png', ext: 'png' },
      { path: 'c.png', ext: 'png' },
      { path: 'd.mp4', ext: 'mp4' },
      { path: 'e.mp4', ext: 'mp4' }
    ]
    const out = await filterSupportedFiles(files, query)
    expect(query).toHaveBeenCalledTimes(2) // png + mp4 各一次，不是 5 次
    expect(out.map((f) => f.path)).toEqual(['a.png', 'b.png', 'c.png'])
  })

  it('preserves input order of kept files', async () => {
    const query = vi.fn(async (ext: string) => (ext === 'md' ? ['pdf'] : []))
    const files = [
      { path: '1.xyz', ext: 'xyz' },
      { path: '2.md', ext: 'md' },
      { path: '3.md', ext: 'md' }
    ]
    const out = await filterSupportedFiles(files, query)
    expect(out.map((f) => f.path)).toEqual(['2.md', '3.md'])
  })

  it('returns empty when nothing is supported', async () => {
    const query = vi.fn(async () => [])
    const out = await filterSupportedFiles([{ path: 'a.xyz', ext: 'xyz' }], query)
    expect(out).toEqual([])
  })

  it('handles empty input without querying', async () => {
    const query = vi.fn(async () => ['x'])
    const out = await filterSupportedFiles([], query)
    expect(out).toEqual([])
    expect(query).not.toHaveBeenCalled()
  })
})

describe('uniqueExts', () => {
  it('returns distinct extensions in first-seen order', () => {
    const files = [
      { path: 'a.png', ext: 'png' },
      { path: 'b.MP4', ext: 'mp4' },
      { path: 'c.png', ext: 'png' }
    ]
    expect(uniqueExts(files)).toEqual(['png', 'mp4'])
  })
})

describe('hasMixedExts', () => {
  it('true when more than one distinct extension', () => {
    expect(hasMixedExts([{ ext: 'png' }, { ext: 'png' }, { ext: 'mp4' }])).toBe(true)
  })
  it('false when a single extension regardless of count', () => {
    expect(hasMixedExts([{ ext: 'png' }, { ext: 'png' }])).toBe(false)
    expect(hasMixedExts([{ ext: 'png' }])).toBe(false)
  })
  it('false for empty input', () => {
    expect(hasMixedExts([])).toBe(false)
  })
})
