import { extname, basename, join, dirname } from 'node:path'
import { existsSync } from 'node:fs'

export interface NamingOptions {
  /** target directory; if undefined, use the source file's directory */
  outDir?: string
  /** if true, overwrite existing target; otherwise append _1, _2, … */
  overwrite?: boolean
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

  const direct = join(dir, `${base}${ext}`)
  if (options.overwrite || !existsSync(direct)) return direct

  let i = 1
  for (;;) {
    const candidate = join(dir, `${base}_${i}${ext}`)
    if (!existsSync(candidate)) return candidate
    i++
  }
}
