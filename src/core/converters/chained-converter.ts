import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { DOC } from '../../shared/formats'
import type { ConverterRegistry } from '../converter-registry'
import type { Converter, ConversionResult } from '../types'

// 任意 pandoc 文档 -> pdf，途经 html：src -> html（DocConverter）-> pdf（HtmlPdfConverter）。
// html 本身已直连 html->pdf，故 directions 排除 html 源。
function buildDirections(): Array<[string, string]> {
  const docs = DOC as readonly string[]
  return docs.filter((s) => s !== 'html').map((s) => [s, 'pdf'] as [string, string])
}

export class ChainedConverter implements Converter {
  readonly directions = buildDirections()
  // 懒查找 registry：规避注册顺序耦合（convert 时才查 html->pdf）。
  constructor(private registry: ConverterRegistry) {}

  async convert(
    inputPath: string,
    _targetExt: string,
    _params: unknown,
    outputPath: string,
    onProgress?: (fraction: number) => void,
    signal?: AbortSignal
  ): Promise<ConversionResult> {
    const src = extname(inputPath).replace(/^\./, '').toLowerCase()
    const step1 = this.registry.lookup(src, 'html')
    const step2 = this.registry.lookup('html', 'pdf')
    if (!step1) throw new Error(`链式转换缺少 ${src} -> html 步骤`)
    if (!step2) throw new Error(`链式转换缺少 html -> pdf 步骤`)

    const tmp = join(tmpdir(), `convbox-chain-${process.pid}-${Math.round(performance.now())}.html`)
    try {
      // signal 透传给两子步：任一步的 spawn 进程都可被取消杀死；步骤间再显式检查 abort。
      await step1.convert(inputPath, 'html', undefined, tmp, (f) => onProgress?.(f * 0.5), signal)
      if (signal?.aborted) throw new Error('canceled')
      await step2.convert(tmp, 'pdf', undefined, outputPath, (f) => onProgress?.(0.5 + f * 0.5), signal)
      return { outputPath }
    } catch (e) {
      throw new Error(`doc -> pdf 失败：${(e as Error).message}`)
    } finally {
      rmSync(tmp, { force: true })
    }
  }
}
