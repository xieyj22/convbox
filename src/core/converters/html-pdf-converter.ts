import { writeFileSync } from 'node:fs'
import type { Converter, ConversionResult } from '../types'

/** 由 main 进程注入：用隐藏 BrowserWindow + webContents.printToPDF 渲染 HTML 为 PDF。 */
export type PrintToPdf = (htmlPath: string) => Promise<Buffer>

/**
 * html/htm → pdf，复用 Electron 自带打印，无需引入 chromium/headless 外部引擎。
 * core 层不依赖 Electron——printToPdf 由 main 注入，便于单测（注入 stub）。
 */
export class HtmlPdfConverter implements Converter {
  readonly directions: ReadonlyArray<readonly [string, string]> = [['html', 'pdf'], ['htm', 'pdf']]
  constructor(private printToPdf: PrintToPdf) {}

  async convert(
    inputPath: string,
    _targetExt: string,
    _params: unknown,
    outputPath: string
  ): Promise<ConversionResult> {
    const buf = await this.printToPdf(inputPath)
    writeFileSync(outputPath, buf)
    return { outputPath }
  }
}
