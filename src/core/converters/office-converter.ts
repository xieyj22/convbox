import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { abortOnSignal } from '../abort'
import type { Converter, ConversionResult } from '../types'

// LibreOffice 按"应用模块"组织:Writer / Impress / Calc。只在同模块内互转 + 各自 ->pdf;
// 跨模块无导出滤镜(实测 docx->pptx 报 "no export filter found")——正如音频->视频无意义。
// 故 OFFICE 8 格式分三簇,簇内互转 + 簇内 ->pdf。纯文本 <-> Office 的桥仍归 DocConverter(pandoc)。
const MODULES: ReadonlyArray<readonly string[]> = [
  ['docx', 'odt', 'rtf'], // Writer
  ['pptx', 'odp'],        // Impress
  ['xlsx', 'ods', 'csv']  // Calc
]

function buildDirections(): Array<[string, string]> {
  const dirs: Array<[string, string]> = []
  for (const g of MODULES) {
    for (const s of g) for (const t of g) if (s !== t) dirs.push([s, t]) // 簇内互转
    for (const s of g) dirs.push([s, 'pdf'])                             // 簇内 -> pdf
  }
  return dirs
}

// 模块级 mutex:LibreOffice headless 并发不可靠(单例/profile 锁),所有 soffice 调用串行。
let chain: Promise<unknown> = Promise.resolve()
export function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn)
  chain = run.then(
    () => undefined,
    () => undefined
  )
  return run as Promise<T>
}

// 持久化 UserInstallation profile:批量调用时反复新建 profile 会触发 LO 单例守护进程冲突
// (部分方向报 "Could not find platform independent libraries")。固定一个 profile 由 mutex
// 串行复用,只初始化一次,稳定且更快。outdir 仍每调用独立(产出文件后即清)。
// 懒初始化:仅在实际用到 soffice 时创建(mutex 串行 → 无竞态)。
let profileDir: string | undefined
function getProfileDir(): string {
  if (!profileDir) profileDir = mkdtempSync(join(tmpdir(), 'convbox-lo-profile-'))
  return profileDir
}

/**
 * soffice(LibreOffice headless)接管原生 Office 簇互转 + 簇 -> pdf。
 * 每次 convert 用独立 UserInstallation profile 避免共享锁;产出 <basename>.<tgt> 后移到 outputPath。
 */
export class OfficeConverter implements Converter {
  readonly directions = buildDirections()
  constructor(private soffice: string) {}

  async convert(
    inputPath: string,
    targetExt: string,
    _params: unknown,
    outputPath: string,
    _onProgress?: (fraction: number) => void,
    signal?: AbortSignal
  ): Promise<ConversionResult> {
    const tgt = targetExt.replace(/^\./, '').toLowerCase()
    return withLock(() => this.runOnce(inputPath, tgt, outputPath, signal))
  }

  private runOnce(
    inputPath: string,
    tgt: string,
    outputPath: string,
    signal?: AbortSignal
  ): Promise<ConversionResult> {
    const tmp = mkdtempSync(join(tmpdir(), 'convbox-lo-'))
    const profile = pathToFileURL(getProfileDir()).toString()
    const produced = join(tmp, basename(inputPath, extname(inputPath)) + '.' + tgt)
    return new Promise<ConversionResult>((resolve, reject) => {
      const args = [
        '--headless',
        '--norestore',
        `-env:UserInstallation=${profile}`,
        '--convert-to',
        tgt,
        '--outdir',
        tmp,
        inputPath
      ]
      const p = spawn(this.soffice, args)
      abortOnSignal(p, signal) // 取消即杀进程(Bug①)
      let stderr = ''
      p.stderr.on('data', (d) => (stderr += d))
      p.on('error', reject)
      p.on('close', (code) => {
        try {
          if (code !== 0) throw new Error(`soffice 失败 (code ${code})：${stderr.slice(-500)}`)
          if (!existsSync(produced)) throw new Error(`soffice 未产出预期文件：${produced}`)
          renameSync(produced, outputPath)
          resolve({ outputPath })
        } catch (e) {
          reject(e)
        } finally {
          rmSync(tmp, { recursive: true, force: true })
        }
      })
    })
  }
}
