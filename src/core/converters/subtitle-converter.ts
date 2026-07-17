import { spawn } from 'node:child_process'
import { SUBTITLE } from '../../shared/formats'
import type { EnginePaths } from '../engine-locator'
import { abortOnSignal } from '../abort'
import type { Converter, ConversionResult } from '../types'

const SUB = SUBTITLE as readonly string[]

function buildDirections(): Array<[string, string]> {
  const dirs: Array<[string, string]> = []
  for (const s of SUB) for (const t of SUB) if (s !== t) dirs.push([s, t])
  return dirs
}

// 已知需要显式 -c:s 的方向（其余 ffmpeg 按输出扩展名自选编码器）。
// ass/ssa 输出若缺 -c:s ass，部分 ffmpeg 版本会复用输入 codec 导致容器不匹配。
const CODEC: Record<string, string> = {
  ass: 'ass',
  ssa: 'ass'
}

export class SubtitleConverter implements Converter {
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
    const ext = targetExt.replace(/^\./, '').toLowerCase()
    const args = ['-y', '-i', inputPath]
    if (CODEC[ext]) args.push('-c:s', CODEC[ext])
    args.push(outputPath)
    return new Promise<ConversionResult>((resolve, reject) => {
      const p = spawn(this.engines.ffmpeg, args)
      abortOnSignal(p, signal) // 取消即杀进程（Bug①）
      let stderr = ''
      p.stderr.on('data', (d) => (stderr += d))
      p.on('error', reject)
      p.on('close', (code) => {
        if (code === 0) resolve({ outputPath })
        else reject(new Error(`ffmpeg 字幕失败 (code ${code})：${stderr.slice(-500)}`))
      })
    })
  }
}
