import { describe, it, expect } from 'vitest'
import { domainOf, defaultParams } from '../../src/renderer/src/defaults'

describe('domainOf', () => {
  it('识别四域 + null', () => {
    expect(domainOf('jpg')).toBe('image')
    expect(domainOf('.PNG')).toBe('image')
    expect(domainOf('mp4')).toBe('video')
    expect(domainOf('wav')).toBe('audio')
    expect(domainOf('md')).toBe('doc')
    expect(domainOf('exe')).toBeNull()
  })
})

describe('defaultParams', () => {
  it('image 给 quality', () => {
    expect(defaultParams('jpg')).toEqual({ quality: 80 })
  })
  it('video 给 crf/preset/audioBitrate', () => {
    expect(defaultParams('mp4')).toEqual({ crf: 23, preset: 'medium', audioBitrate: '128k' })
  })
  it('audio 给 bitrate', () => {
    expect(defaultParams('wav')).toEqual({ bitrate: '192k' })
  })
  it('doc/未知 → undefined', () => {
    expect(defaultParams('md')).toBeUndefined()
    expect(defaultParams('exe')).toBeUndefined()
  })
})
