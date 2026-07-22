import { writeFileSync } from 'node:fs'
import { runProcess } from '../run-process'
import type { Converter, ConversionResult } from '../types'

/**
 * pdf -> html,用 poppler 的 pdftohtml。-s 单文档(含全页) / -noframes 无框架 / -stdout
 * 直出 HTML 到 stdout,捕获后写 outputPath——避开 pdftohtml 多文件命名(out/out_ind/out_s)。
 * 有损提取(pdftohtml 输出较朴素,仅文本+结构,不保排版)。
 */
export class PdfHtmlConverter implements Converter {
  readonly directions: ReadonlyArray<readonly [string, string]> = [['pdf', 'html']]
  constructor(private pdftohtml: string) {}

  async convert(
    inputPath: string,
    _targetExt: string,
    _params: unknown,
    outputPath: string,
    _onProgress?: (fraction: number) => void,
    signal?: AbortSignal
  ): Promise<ConversionResult> {
    const res = await runProcess(this.pdftohtml, ['-s', '-noframes', '-stdout', inputPath], signal)
    if (res.code !== 0) throw new Error(`pdftohtml 失败 (code ${res.code})：${res.stderr.slice(-500)}`)
    if (res.stdout.length === 0) throw new Error(`pdftohtml 无输出：${res.stderr.slice(-500)}`)
    writeFileSync(outputPath, res.stdout)
    return { outputPath }
  }
}
