const PREFERENCE: Record<string, string[]> = {
  bmp: ['png'],
  svg: ['png'],
  tif: ['png'],
  tiff: ['png'],
  png: ['webp'],
  jpg: ['webp'],
  jpeg: ['webp'],
  gif: ['png'],
  webp: ['png'],
  avif: ['png']
}

/**
 * Pick a sensible default target extension for a dropped source,
 * given what the registry actually supports. Returns null if nothing
 * is supported for this source.
 */
export function recommendTarget(srcExt: string, supported: string[]): string | null {
  const ext = srcExt.replace(/^\./, '').toLowerCase()
  for (const p of PREFERENCE[ext] ?? []) {
    if (supported.includes(p)) return p
  }
  return supported[0] ?? null
}
