import type { Converter } from './types'

export class ConverterRegistry {
  private map = new Map<string, Converter>()

  private key(src: string, tgt: string): string {
    const s = src.replace(/^\./, '').toLowerCase()
    const t = tgt.replace(/^\./, '').toLowerCase()
    return `${s}->${t}`
  }

  register(converter: Converter): void {
    for (const [src, tgt] of converter.directions) {
      this.map.set(this.key(src, tgt), converter)
    }
  }

  lookup(srcExt: string, tgtExt: string): Converter | undefined {
    return this.map.get(this.key(srcExt, tgtExt))
  }

  directions(): Array<[string, string]> {
    return Array.from(this.map.keys()).map(k => {
      const [s, t] = k.split('->')
      return [s, t] as [string, string]
    })
  }

  targetsFrom(srcExt: string): string[] {
    const src = srcExt.replace(/^\./, '').toLowerCase()
    const out: string[] = []
    for (const k of this.map.keys()) {
      const [s, t] = k.split('->')
      if (s === src) out.push(t)
    }
    return out
  }
}
