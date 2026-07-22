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
  it('video 给 encoder/crf/preset/audioBitrate', () => {
    expect(defaultParams('mp4')).toEqual({ encoder: 'x264', crf: 23, preset: 'medium', audioBitrate: '128k' })
  })
  it('audio 给 bitrate', () => {
    expect(defaultParams('wav')).toEqual({ bitrate: '192k' })
  })
  it('doc/未知 → undefined', () => {
    expect(defaultParams('md')).toBeUndefined()
    expect(defaultParams('exe')).toBeUndefined()
  })
  it('office → undefined（Office 走 ParamPanel，无默认参数）', () => {
    expect(defaultParams('docx')).toBeUndefined()
  })
})

describe('domainOf 新域 (subtitle/heic/新文档)', () => {
  it('识别 subtitle', () => {
    expect(domainOf('srt')).toBe('subtitle')
    expect(domainOf('vtt')).toBe('subtitle')
    expect(domainOf('ass')).toBe('subtitle')
  })
  it('识别 heic 与新文档格式', () => {
    expect(domainOf('heic')).toBe('image')
    expect(domainOf('typst')).toBe('doc')
    expect(domainOf('odt')).toBe('office')
    expect(domainOf('ipynb')).toBe('doc')
  })
  it('字幕默认参数为 undefined', () => {
    expect(defaultParams('srt')).toBeUndefined()
  })
})
