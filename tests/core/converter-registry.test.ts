import { describe, it, expect } from 'vitest'
import { ConverterRegistry } from '../../src/core/converter-registry'
import type { Converter } from '../../src/core/types'

function fakeConverter(dirs: Array<[string, string]>): Converter {
  return {
    directions: dirs,
    async convert(_i, _t, _p, outputPath) {
      return { outputPath }
    }
  }
}

describe('ConverterRegistry', () => {
  it('registers and looks up by (src, tgt)', () => {
    const r = new ConverterRegistry()
    r.register(fakeConverter([['bmp', 'png'], ['png', 'webp']]))
    expect(r.lookup('bmp', 'png')).toBeDefined()
    expect(r.lookup('png', 'webp')).toBeDefined()
    expect(r.lookup('bmp', 'webp')).toBeUndefined()
  })

  it('normalizes dots and case', () => {
    const r = new ConverterRegistry()
    r.register(fakeConverter([['jpg', 'png']]))
    expect(r.lookup('.JPG', '.PNG')).toBeDefined()
    expect(r.lookup('JPG', 'PNG')).toBeDefined()
  })

  it('lists all directions', () => {
    const r = new ConverterRegistry()
    r.register(fakeConverter([['bmp', 'png'], ['png', 'webp']]))
    expect(r.directions().sort()).toEqual([['bmp', 'png'], ['png', 'webp']].sort())
  })

  it('lists reachable targets from a source', () => {
    const r = new ConverterRegistry()
    r.register(fakeConverter([['png', 'webp'], ['png', 'avif'], ['bmp', 'png']]))
    expect(r.targetsFrom('png').sort()).toEqual(['avif', 'webp'])
  })
})
