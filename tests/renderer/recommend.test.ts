import { describe, it, expect } from 'vitest'
import { recommendTarget } from '../../src/renderer/src/recommend'

describe('recommendTarget', () => {
  it('prefers png for lossy/legacy sources', () => {
    expect(recommendTarget('bmp', ['png', 'webp'])).toBe('png')
    expect(recommendTarget('jpg', ['png', 'webp'])).toBe('webp')
  })

  it('returns null when nothing is supported', () => {
    expect(recommendTarget('xyz', [])).toBeNull()
  })

  it('falls back to first supported when preference unavailable', () => {
    expect(recommendTarget('png', ['avif'])).toBe('avif')
  })

  it('strips leading dot and lowercases', () => {
    expect(recommendTarget('.BMP', ['png'])).toBe('png')
  })

  it('heic 推荐 jpg', () => {
    expect(recommendTarget('heic', ['jpg', 'png', 'webp'])).toBe('jpg')
  })

  it('字幕推荐互通格式', () => {
    expect(recommendTarget('srt', ['vtt', 'ass', 'srt'])).toBe('vtt')
    expect(recommendTarget('ass', ['srt', 'vtt'])).toBe('srt')
  })
})
