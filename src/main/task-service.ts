import type { ConverterRegistry, TaskQueue, Task, ProgressEvent, TargetSpec } from '../core'

let registry: ConverterRegistry
let queue: TaskQueue

/** Inject the engine (created in main with the correct app path) into this module. */
export function initEngine(reg: ConverterRegistry, q: TaskQueue): void {
  registry = reg
  queue = q
}

function eng(): { registry: ConverterRegistry; queue: TaskQueue } {
  if (!registry || !queue) throw new Error('引擎未初始化（未调用 initEngine）')
  return { registry, queue }
}

export function supportedTargets(srcExt: string): string[] {
  return eng().registry.targetsFrom(srcExt)
}

export function addTask(inputPath: string, sourceExt: string, targets: TargetSpec[]): string {
  return eng().queue.add(inputPath, sourceExt, targets)
}

export function snapshot(): Task[] {
  return eng().queue.all()
}
export function clearTerminal(): void {
  eng().queue.clearTerminal()
}
export function clearAll(): void {
  eng().queue.clearAll()
}
export function cancel(id: string): void {
  eng().queue.cancel(id)
}
export function retry(id: string): void {
  eng().queue.retry(id)
}
export function pause(): void {
  eng().queue.pause()
}
export function resume(): void {
  eng().queue.resume()
}
export function setConcurrency(n: number): void {
  eng().queue.setConcurrency(n)
}
export function setOutDir(dir?: string): void {
  eng().queue.setOutDir(dir)
}
export function setOverwrite(v: boolean): void {
  eng().queue.setOverwrite(v)
}

export function onProgress(cb: (e: ProgressEvent) => void): void {
  eng().queue.on(cb)
}
