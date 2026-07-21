// 拖入/选择文件时，按扩展名去重查询支持目标，避免逐文件 N 次 IPC。
// 用于 DropZone（点击选择）与 App（整窗拖入）两条入口，DRY。

export interface HasExt {
  ext: string
}

/** 收集文件列表里出现过的扩展名，按首次出现顺序去重。 */
export function uniqueExts<T extends HasExt>(files: T[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const f of files) {
    if (!seen.has(f.ext)) {
      seen.add(f.ext)
      out.push(f.ext)
    }
  }
  return out
}

/** 是否含不止一种扩展名——决定拖入文件走"单类型 ParamPanel"还是"按类型审阅弹窗"。 */
export function hasMixedExts<T extends HasExt>(files: T[]): boolean {
  return uniqueExts(files).length > 1
}

/**
 * 过滤出"至少有一个支持目标"的文件，保持原顺序。
 * 关键：每个唯一扩展名只查询一次（缓存），而非逐文件查询。
 */
export async function filterSupportedFiles<T extends HasExt>(
  files: T[],
  querySupported: (ext: string) => Promise<string[]>
): Promise<T[]> {
  const cache = new Map<string, string[]>()
  const ok: T[] = []
  for (const f of files) {
    let sup = cache.get(f.ext)
    if (sup === undefined) {
      sup = await querySupported(f.ext)
      cache.set(f.ext, sup)
    }
    if (sup.length > 0) ok.push(f)
  }
  return ok
}
