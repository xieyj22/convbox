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
})
