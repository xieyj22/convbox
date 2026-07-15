import { join } from 'node:path'
import { existsSync } from 'node:fs'

export interface EnginePaths {
  ffmpeg: string
  ffprobe: string
  pandoc: string
}

/**
 * Resolve bundled engine binaries relative to baseDir.
 * Dev layout (this machine): baseDir/vendor/{ffmpeg-win64,pandoc-win32}/...
 * v2 packaging will pass a resourcesPath-based base instead.
 */
export function locateEngines(baseDir: string): EnginePaths {
  const root = join(baseDir, 'vendor')
  const ffmpeg = join(root, 'ffmpeg-win64', 'ffmpeg.exe')
  const ffprobe = join(root, 'ffmpeg-win64', 'ffprobe.exe')
  const pandoc = join(root, 'pandoc-win32', 'pandoc.exe')
  const missing = [
    ['ffmpeg', ffmpeg],
    ['ffprobe', ffprobe],
    ['pandoc', pandoc]
  ].filter(([, p]) => !existsSync(p))
  if (missing.length) {
    throw new Error(
      `缺少引擎二进制：${missing.map(([n]) => n).join('、')}（请运行 scripts/fetch-ffmpeg.sh 并放置 pandoc）`
    )
  }
  return { ffmpeg, ffprobe, pandoc }
}
