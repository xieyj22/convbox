import { spawn } from 'node:child_process'
import { abortOnSignal } from './abort'

/**
 * spawn 一个外部引擎进程:收集 stdout/stderr,接到 AbortSignal(取消即 kill)。
 * 共享脚手架——office(soffice)/pdf(pdftohtml)/doc(pandoc) 三 converter 复用,
 * 各自在结果上做"产出校验 + 改名/写文件"的差异化逻辑。
 * 非零退出不在此抛——由调用方带各自二进制名报错(保留 "soffice 失败"/"pandoc 失败"
 * 等可辨错误信息),故本函数只对 spawn 本身的 'error' 事件 reject。
 */
export interface RunResult {
  code: number | null
  stdout: Buffer
  stderr: string
}

export function runProcess(
  bin: string,
  args: readonly string[],
  signal?: AbortSignal
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args)
    abortOnSignal(p, signal) // 取消即杀进程(Bug①)
    const chunks: Buffer[] = []
    let stderr = ''
    p.stdout.on('data', (d: Buffer) => chunks.push(d))
    p.stderr.on('data', (d) => (stderr += d))
    p.on('error', reject)
    p.on('close', (code) => resolve({ code, stdout: Buffer.concat(chunks), stderr }))
  })
}
