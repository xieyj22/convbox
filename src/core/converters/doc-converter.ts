import { spawn } from 'node:child_process'
import type { EnginePaths } from '../engine-locator'
import type { Converter, ConversionResult } from '../types'

const DOCS = ['md', 'html', 'docx', 'epub', 'rtf', 'txt', 'latex']

function buildDirections(): Array<[string, string]> {
  const dirs: Array<[string, string]> = []
  for (const s of DOCS) for (const t of DOCS) if (s !== t) dirs.push([s, t])
  return dirs
}

export class DocConverter implements Converter {
  readonly directions = buildDirections()
  constructor(private engines: EnginePaths) {}

  async convert(
    inputPath: string,
    _targetExt: string,
    _params: unknown,
    outputPath: string
  ): Promise<ConversionResult> {
    return new Promise<ConversionResult>((resolve, reject) => {
      const p = spawn(this.engines.pandoc, [inputPath, '-o', outputPath])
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
