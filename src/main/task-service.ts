import { createEngine } from '../core'
import type { Task, ProgressEvent, TargetSpec } from '../core'

const { registry, queue } = createEngine()

export function supportedTargets(srcExt: string): string[] {
  return registry.targetsFrom(srcExt)
}

export function addTask(inputPath: string, sourceExt: string, targets: TargetSpec[]): string {
  return queue.add(inputPath, sourceExt, targets)
}

export function snapshot(): Task[] {
  return queue.all()
}
export function cancel(id: string): void {
  queue.cancel(id)
}
export function retry(id: string): void {
  queue.retry(id)
}
export function pause(): void {
  queue.pause()
}
export function resume(): void {
  queue.resume()
}
export function setConcurrency(n: number): void {
  queue.setConcurrency(n)
}
export function setOutDir(dir?: string): void {
  queue.setOutDir(dir)
}
export function setOverwrite(v: boolean): void {
  queue.setOverwrite(v)
}

export function onProgress(cb: (e: ProgressEvent) => void): void {
  queue.on(cb)
}
