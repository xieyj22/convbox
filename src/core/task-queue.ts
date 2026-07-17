import { randomUUID } from 'node:crypto'
import { cpus } from 'node:os'
import type { ProgressEvent, Task, TargetSpec, TaskStatus } from './types'
import { computeOutputPath } from './output-naming'
import type { ConverterRegistry } from './converter-registry'

export interface QueueOptions {
  concurrency?: number
  outDir?: string
  overwrite?: boolean
}

type Listener = (e: ProgressEvent) => void

export class TaskQueue {
  private tasks = new Map<string, Task>()
  private order: string[] = []
  private running = 0
  private concurrency: number
  private outDir?: string
  private overwrite: boolean
  private paused = false
  private canceled = new Set<string>()
  private reserved = new Set<string>()
  private controllers = new Map<string, AbortController>()
  private listeners = new Set<Listener>()
  private drain: (() => void) | null = null

  constructor(private registry: ConverterRegistry, options: QueueOptions = {}) {
    this.concurrency = options.concurrency ?? Math.max(1, cpus().length - 1)
    this.outDir = options.outDir
    this.overwrite = options.overwrite ?? false
  }

  on(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  setConcurrency(n: number): void { this.concurrency = Math.max(1, n); this.pump() }
  setOutDir(dir?: string): void { this.outDir = dir }
  setOverwrite(v: boolean): void { this.overwrite = v }

  add(inputPath: string, sourceExt: string, targets: TargetSpec[]): string {
    const id = randomUUID()
    this.tasks.set(id, { id, inputPath, sourceExt, targets, status: 'queued', progress: 0, outputs: [] })
    this.order.push(id)
    queueMicrotask(() => this.pump())
    return id
  }

  get(id: string): Task | undefined { return this.tasks.get(id) }
  all(): Task[] { return this.order.map(id => this.tasks.get(id)!) }

  /** 移除已终结（done/failed/canceled）的任务，保留 queued/running。 */
  clearTerminal(): void {
    const keep: string[] = []
    for (const id of this.order) {
      const t = this.tasks.get(id)!
      if (t.status === 'queued' || t.status === 'running') keep.push(id)
      else this.tasks.delete(id)
    }
    this.order = keep
  }

  /** 清空全部任务（running 标 canceled；底层进程可能跑完但 UI 移除）。 */
  clearAll(): void {
    for (const id of this.order) {
      const t = this.tasks.get(id)
      if (t && (t.status === 'queued' || t.status === 'running')) {
        this.canceled.add(id)
        this.controllers.get(id)?.abort() // 杀死进行中的底层进程（Bug①）
        t.status = 'canceled'
        this.emit({ taskId: id, status: 'canceled', progress: t.progress, outputs: t.outputs })
      }
    }
    this.tasks.clear()
    this.order = []
  }

  pause(): void { this.paused = true }
  resume(): void { this.paused = false; this.pump() }

  cancel(id: string): void {
    this.canceled.add(id)
    this.controllers.get(id)?.abort() // 杀死进行中的底层进程（Bug①）
    const t = this.tasks.get(id)
    if (t && t.status === 'queued') {
      t.status = 'canceled'
      this.emit({ taskId: id, status: 'canceled', progress: 0, outputs: [] })
      this.pump()
    }
  }

  retry(id: string): void {
    const t = this.tasks.get(id)
    if (!t) return
    t.status = 'queued'; t.progress = 0; t.outputs = []; t.error = undefined
    this.canceled.delete(id)
    this.pump()
  }

  async idle(): Promise<void> {
    if (this.allTerminal()) return
    return new Promise(resolve => { this.drain = resolve })
  }

  private allTerminal(): boolean {
    for (const t of this.tasks.values()) {
      if (t.status === 'queued' || t.status === 'running') return false
    }
    return true
  }

  private emit(e: ProgressEvent): void {
    for (const l of this.listeners) l(e)
  }

  private pump(): void {
    if (this.paused) return
    while (this.running < this.concurrency) {
      const nextId = this.order.find(id => this.tasks.get(id)!.status === 'queued')
      if (!nextId) break
      void this.run(this.tasks.get(nextId)!)
    }
    if (this.allTerminal() && this.drain) {
      const cb = this.drain; this.drain = null; cb()
    }
  }

  private async run(task: Task): Promise<void> {
    if (this.canceled.has(task.id)) {
      task.status = 'canceled'
      this.emit({ taskId: task.id, status: 'canceled', progress: 0, outputs: [] })
      this.pump(); return
    }
    task.status = 'running'; task.progress = 0
    this.running++
    const controller = new AbortController()
    this.controllers.set(task.id, controller)
    this.emit({ taskId: task.id, status: 'running', progress: 0, outputs: [] })

    const myReserved: string[] = []
    try {
      for (let i = 0; i < task.targets.length; i++) {
        if (this.canceled.has(task.id)) throw new Error('canceled')
        const spec = task.targets[i]
        const converter = this.registry.lookup(task.sourceExt, spec.targetExt)
        if (!converter) throw new Error(`不支持 ${task.sourceExt} → ${spec.targetExt} 的转换`)
        // 同步块内选路径并预留：computeOutputPath 与 reserved.add 之间无 await，
        // JS 单线程保证并发任务不会交错拿到同一路径（修 TOCTOU）。
        const outputPath = computeOutputPath(task.inputPath, spec.targetExt, { outDir: this.outDir, overwrite: this.overwrite, isReserved: (p) => this.reserved.has(p) })
        this.reserved.add(outputPath)
        myReserved.push(outputPath)
        const baseProgress = Math.round((i / task.targets.length) * 100)
        const span = 100 / task.targets.length
        let lastEmitted = -Infinity
        await converter.convert(
          task.inputPath, spec.targetExt, spec.params, outputPath,
          (fraction) => {
            const p = Math.min(99, Math.round(baseProgress + fraction * span))
            // 增量节流：Δ<2% 不 emit，消除 ffmpeg 每行 progress 的洪流。
            // 状态变化（running 起/target 边界/done/failed/canceled）不受此节流。
            if (p - lastEmitted >= 2) {
              lastEmitted = p
              task.progress = p
              this.emit({ taskId: task.id, status: 'running', progress: p, outputs: [...task.outputs] })
            }
          },
          controller.signal
        )
        task.outputs.push(outputPath)
        this.emit({
          taskId: task.id, status: 'running',
          progress: Math.round(((i + 1) / task.targets.length) * 100),
          outputs: [...task.outputs]
        })
      }
      task.status = 'done'; task.progress = 100
      this.emit({ taskId: task.id, status: 'done', progress: 100, outputs: task.outputs })
    } catch (err) {
      if (this.canceled.has(task.id)) {
        task.status = 'canceled'
        this.emit({ taskId: task.id, status: 'canceled', progress: task.progress, outputs: task.outputs })
      } else {
        task.status = 'failed'
        task.error = err instanceof Error ? err.message : String(err)
        this.emit({ taskId: task.id, status: 'failed', progress: task.progress, outputs: task.outputs, error: task.error })
      }
    } finally {
      this.controllers.delete(task.id)
      for (const p of myReserved) this.reserved.delete(p)
      this.running--
      this.pump()
    }
  }
}
