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
      const k = this.key(src, tgt)
      // dev 期守"零重叠"不变量:last-wins 会静默覆盖,此处对意外重叠告警,避免方向被悄悄影子化。
      // 生产期(NODE_ENV=production)不执行,零开销。已知的设计性覆盖不应触发——若触发即真 bug。
      if (process.env.NODE_ENV !== 'production' && this.map.has(k)) {
        console.warn(
          `[convbox] 转换器方向重叠(last-wins 静默覆盖)：${k} 已注册,现被 ${converter.constructor?.name ?? 'Converter'} 覆盖`
        )
      }
      this.map.set(k, converter)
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
