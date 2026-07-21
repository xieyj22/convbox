import { join } from 'node:path'
import { existsSync } from 'node:fs'

export interface EnginePaths {
  ffmpeg: string
  ffprobe: string
  pandoc: string
  soffice?: string     // 可选:系统装的 LibreOffice(不打包)
  pdftohtml?: string   // 可选:vendor 的 poppler
}

// 注意:不能用 path.join('C:', ...)——Node 对裸盘符 'C:' 不补分隔符,会得到 'C:Program Files'。
// 字面量为 Windows 默认安装路径;CONVBOX_SOFFICE 每次调用现读(支持运行时/测试覆盖)。
function sofficeCandidates(): string[] {
  return [
    process.env.CONVBOX_SOFFICE,
    'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
    'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'
  ].filter((p): p is string => !!p)
}

function findFirst(candidates: string[]): string | undefined {
  return candidates.find((p) => existsSync(p))
}

/**
 * Resolve engines under baseDir/vendor. 必需引擎(ffmpeg/ffprobe/pandoc)缺失抛错;
 * 可选引擎(soffice 系统装 / pdftohtml vendor)缺失返回 undefined,不报错。
 */
export function locateEngines(baseDir: string): EnginePaths {
  const root = join(baseDir, 'vendor')
  const ffmpeg = join(root, 'ffmpeg-win64', 'ffmpeg.exe')
  const ffprobe = join(root, 'ffmpeg-win64', 'ffprobe.exe')
  const pandoc = join(root, 'pandoc-win32', 'pandoc.exe')
  const requiredMissing = [
    ['ffmpeg', ffmpeg],
    ['ffprobe', ffprobe],
    ['pandoc', pandoc]
  ].filter(([, p]) => !existsSync(p))
  if (requiredMissing.length) {
    throw new Error(
      `缺少引擎二进制：${requiredMissing.map(([n]) => n).join('、')}（请运行 scripts/fetch-ffmpeg.sh 并放置 pandoc）`
    )
  }
  const pdftohtml = join(root, 'poppler-win64', 'pdftohtml.exe')
  return {
    ffmpeg,
    ffprobe,
    pandoc,
    soffice: findFirst(sofficeCandidates()),
    pdftohtml: existsSync(pdftohtml) ? pdftohtml : undefined
  }
}
