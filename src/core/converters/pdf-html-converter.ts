import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { abortOnSignal } from '../abort'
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
    return new Promise<ConversionResult>((resolve, reject) => {
      const p = spawn(this.pdftohtml, ['-s', '-noframes', '-stdout', inputPath])
      abortOnSignal(p, signal) // 取消即杀进程(Bug①)
      const chunks: Buffer[] = []
      let stderr = ''
      p.stdout.on('data', (d: Buffer) => chunks.push(d))
      p.stderr.on('data', (d) => (stderr += d))
      p.on('error', reject)
      p.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(`pdftohtml 失败 (code ${code})：${stderr.slice(-500)}`))
          return
        }
        const html = Buffer.concat(chunks)
        if (html.length === 0) {
          reject(new Error(`pdftohtml 无输出：${stderr.slice(-500)}`))
          return
        }
        writeFileSync(outputPath, html)
        resolve({ outputPath })
      })
    })
  }
}
