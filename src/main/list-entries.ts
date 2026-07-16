import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { FileEntry } from '../shared/api'

function extOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

/** 枚举 folder 下的文件。recursive=false 只读顶层；目录与不可读条目跳过。 */
export function listEntries(folder: string, recursive: boolean): FileEntry[] {
  const out: FileEntry[] = []
  const walk = (dir: string): void => {
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch {
      return
    }
    for (const name of names) {
      const fp = join(dir, name)
      let st
      try {
        st = statSync(fp)
      } catch {
        continue
      }
      if (st.isDirectory()) {
        if (recursive) walk(fp)
      } else if (st.isFile()) {
        out.push({ path: fp, name, size: st.size, ext: extOf(name) })
      }
    }
  }
  walk(folder)
  return out
}

/** 把路径列表拆成文件 vs 文件夹（供拖入分类）。stat 失败的归为文件。 */
export function classifyPaths(paths: string[]): { files: string[]; folders: string[] } {
  const files: string[] = []
  const folders: string[] = []
  for (const p of paths) {
    try {
      if (statSync(p).isDirectory()) folders.push(p)
      else files.push(p)
    } catch {
      files.push(p)
    }
  }
  return { files, folders }
}
