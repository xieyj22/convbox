import { describe, it, expect } from 'vitest'
import {
  IMAGE, VIDEO, AUDIO, DOC, SUBTITLE,
  domainOf,
  FORMAT_GROUPS
} from '../../src/shared/formats'

describe('format constants', () => {
  it('IMAGE 含 heic（新只读源）', () => {
    expect((IMAGE as readonly string[]).includes('heic')).toBe(true)
    expect((IMAGE as readonly string[]).includes('jpg')).toBe(true)
  })

  it('DOC 含 7 个新格式', () => {
    for (const f of ['odt', 'pptx', 'rst', 'org', 'typst', 'ipynb', 'asciidoc']) {
      expect((DOC as readonly string[]).includes(f)).toBe(true)
    }
  })

  it('SUBTITLE 四格式（实测 ffmpeg 可编解码）', () => {
    expect([...SUBTITLE].sort()).toEqual(['ass', 'srt', 'ssa', 'vtt'])
  })
})

describe('domainOf', () => {
  it('识别五域 + null', () => {
    expect(domainOf('jpg')).toBe('image')
    expect(domainOf('heic')).toBe('image')
    expect(domainOf('mp4')).toBe('video')
    expect(domainOf('wav')).toBe('audio')
    expect(domainOf('md')).toBe('doc')
    expect(domainOf('typst')).toBe('doc')
    expect(domainOf('srt')).toBe('subtitle')
    expect(domainOf('exe')).toBeNull()
  })

  it('规范化点号与大小写', () => {
    expect(domainOf('.PNG')).toBe('image')
    expect(domainOf('.HEIC')).toBe('image')
  })
})

describe('FORMAT_GROUPS', () => {
  it('含五个域标签', () => {
    expect(FORMAT_GROUPS.map(g => g.name)).toEqual(['图片', '视频', '音频', '文档', '字幕'])
  })
})
