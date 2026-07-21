import { describe, it, expect } from 'vitest'
import {
  IMAGE, VIDEO, AUDIO, DOC, OFFICE, SUBTITLE,
  domainOf,
  FORMAT_GROUPS
} from '../../src/shared/formats'

describe('format constants', () => {
  it('IMAGE 含 heic（新只读源）', () => {
    expect((IMAGE as readonly string[]).includes('heic')).toBe(true)
    expect((IMAGE as readonly string[]).includes('jpg')).toBe(true)
  })

  it('DOC 含纯文本格式,不含已迁出的 Office 原生', () => {
    for (const f of ['rst', 'org', 'typst', 'ipynb', 'asciidoc', 'md', 'html', 'txt', 'latex', 'epub']) {
      expect((DOC as readonly string[]).includes(f)).toBe(true)
    }
    expect((DOC as readonly string[]).includes('docx')).toBe(false)
    expect((DOC as readonly string[]).includes('odt')).toBe(false)
  })
  it('OFFICE 含原生 Office 簇(含新 xlsx/ods/odp/csv)', () => {
    for (const f of ['docx', 'pptx', 'odt', 'rtf', 'xlsx', 'ods', 'odp', 'csv']) {
      expect((OFFICE as readonly string[]).includes(f)).toBe(true)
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

  it('识别 office 域', () => {
    expect(domainOf('docx')).toBe('office')
    expect(domainOf('xlsx')).toBe('office')
    expect(domainOf('pptx')).toBe('office')
  })
})

describe('FORMAT_GROUPS', () => {
  it('含六个域标签(加 Office)', () => {
    expect(FORMAT_GROUPS.map(g => g.name)).toEqual(['图片', '视频', '音频', '文档', 'Office', '字幕'])
  })
})
