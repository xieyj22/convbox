import { spawn } from 'node:child_process'
import { extname } from 'node:path'
import { DOC, OFFICE } from '../../shared/formats'
import type { EnginePaths } from '../engine-locator'
import { abortOnSignal } from '../abort'
import type { Converter, ConversionResult } from '../types'

// pandoc 扩展名 -> 读取/写入格式 id。实测 .typst 扩展名推断失败须显式 -t typst；
// .txt 写出用 plain writer（保留纯文本，不留 markdown 标记），读入按 markdown 容错。
const READ_ID: Record<string, string> = {
  md: 'markdown', html: 'html', docx: 'docx', epub: 'epub', rtf: 'rtf',
  txt: 'markdown', latex: 'latex', odt: 'odt', pptx: 'pptx', rst: 'rst',
  org: 'org', typst: 'typst', ipynb: 'ipynb', asciidoc: 'asciidoc'
}
const WRITE_ID: Record<string, string> = { ...READ_ID, txt: 'plain' }

const norm = (e: string) => e.replace(/^\./, '').toLowerCase()

// pandoc 能读写的 Office 子集(由 READ_ID 决定)= docx/pptx/odt/rtf;xlsx/ods/odp/csv 归 soffice 簇内
const PANDOC_OFFICE = (OFFICE as readonly string[]).filter((e) => READ_ID[e])

function buildDirections(): Array<[string, string]> {
  const docs = DOC as readonly string[]
  const dirs: Array<[string, string]> = []
  for (const s of docs) for (const t of docs) if (s !== t) dirs.push([s, t])   // 纯文本互转
  for (const s of docs) for (const t of PANDOC_OFFICE) dirs.push([s, t])       // 纯文本 -> Office
  for (const s of PANDOC_OFFICE) for (const t of docs) dirs.push([s, t])       // Office -> 纯文本
  return dirs
}

export class DocConverter implements Converter {
  readonly directions = buildDirections()
  constructor(private engines: EnginePaths) {}

  async convert(
    inputPath: string,
    targetExt: string,
    _params: unknown,
    outputPath: string,
    _onProgress?: (fraction: number) => void,
    signal?: AbortSignal
  ): Promise<ConversionResult> {
    const src = norm(extname(inputPath))
    const tgt = norm(targetExt)
    return new Promise<ConversionResult>((resolve, reject) => {
      const args = [inputPath]
      if (READ_ID[src]) args.push('-f', READ_ID[src])
      if (WRITE_ID[tgt]) args.push('-t', WRITE_ID[tgt])
      args.push('-o', outputPath)
      const p = spawn(this.engines.pandoc, args)
      abortOnSignal(p, signal) // 取消即杀进程（Bug①）
      let stderr = ''
      p.stderr.on('data', (d) => (stderr += d))
      p.on('error', reject)
      p.on('close', (code) => {
        if (code === 0) resolve({ outputPath })
        else reject(new Error(`pandoc 失败 (code ${code})：${stderr.slice(-500)}`))
      })
    })
  }
}
