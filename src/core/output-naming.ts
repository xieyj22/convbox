import { extname, basename, join, dirname } from 'node:path'
import { existsSync } from 'node:fs'

export interface NamingOptions {
  /** target directory; if undefined, use the source file's directory */
  outDir?: string
  /** if true, overwrite existing target; otherwise append _1, _2, … */
  overwrite?: boolean
  /** 并发 TOCTOU 修复：若给定，已被 in-flight 预留的路径也视为占用，选下一后缀。 */
  isReserved?: (path: string) => boolean
}

/**
 * Compute a non-colliding output path for a converted file.
 * Strategy: source base name + target extension; on conflict append _1, _2...
 * The source file is never modified or deleted — only a new file is produced.
 */
export function computeOutputPath(
  inputPath: string,
  targetExt: string,
  options: NamingOptions = {}
): string {
  const dir = options.outDir ?? dirname(inputPath)
  const base = basename(inputPath, extname(inputPath))
  const ext = '.' + targetExt.replace(/^\./, '').toLowerCase()
  const taken = (p: string) => existsSync(p) || options.isReserved?.(p) === true

  const direct = join(dir, `${base}${ext}`)
  if (options.overwrite || !taken(direct)) return direct

  let i = 1
  for (;;) {
    const candidate = join(dir, `${base}_${i}${ext}`)
    if (!taken(candidate)) return candidate
    i++
  }
}
