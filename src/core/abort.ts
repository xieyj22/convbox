import type { ChildProcess } from 'node:child_process'

/**
 * 把 AbortSignal 接到子进程：abort 即 kill，让进行中的 spawn 转换可被取消。
 * 进程正常退出后摘除监听，避免监听器泄漏。
 */
export function abortOnSignal(child: ChildProcess, signal?: AbortSignal): void {
  if (!signal) return
  const kill = () => child.kill()
  if (signal.aborted) kill()
  else {
    signal.addEventListener('abort', kill, { once: true })
    child.once('close', () => signal.removeEventListener('abort', kill))
  }
}
