import { describe, it, expect } from 'vitest'
import { writeFileSync, mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TaskQueue } from '../../src/core/task-queue'
import { ConverterRegistry } from '../../src/core/converter-registry'
import type { Converter, ProgressEvent } from '../../src/core/types'

function dir(): string {
  return mkdtempSync(join(tmpdir(), 'convbox-q-'))
}

describe('TaskQueue', () => {
  it('runs at most `concurrency` tasks at once', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    let active = 0
    let maxActive = 0
    r.register({
      directions: [['a', 'b']],
      async convert(_i, _t, _p, outputPath) {
        active++; maxActive = Math.max(maxActive, active)
        await new Promise(res => setTimeout(res, 30))
        active--; writeFileSync(outputPath, 'x')
        return { outputPath }
      }
    })
    const q = new TaskQueue(r, { concurrency: 2 })
    for (let i = 0; i < 5; i++) {
      writeFileSync(join(d, `f${i}.a`), 'x')
      q.add(join(d, `f${i}.a`), 'a', [{ targetExt: 'b' }])
    }
    await q.idle()
    expect(maxActive).toBeLessThanOrEqual(2)
    expect(maxActive).toBeGreaterThan(1)
  })

  it('isolates failures', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    r.register({
      directions: [['a', 'b']],
      async convert(_i, _t, _p, outputPath) {
        if (outputPath.includes('boom')) throw new Error('boom')
        writeFileSync(outputPath, 'x')
        return { outputPath }
      }
    })
    const q = new TaskQueue(r, { concurrency: 1 })
    q.add(join(d, 'ok1.a'), 'a', [{ targetExt: 'b' }])
    q.add(join(d, 'boom.a'), 'a', [{ targetExt: 'b' }])
    q.add(join(d, 'ok2.a'), 'a', [{ targetExt: 'b' }])
    await q.idle()
    expect(q.all().map(t => t.status)).toEqual(['done', 'failed', 'done'])
    expect(q.all()[1].error).toBe('boom')
  })

  it('emits running then done events', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    r.register({
      directions: [['a', 'b']],
      async convert(_i, _t, _p, outputPath) {
        writeFileSync(outputPath, 'x'); return { outputPath }
      }
    })
    const q = new TaskQueue(r, { concurrency: 1 })
    const ev: ProgressEvent[] = []
    q.on(e => ev.push(e))
    q.add(join(d, 'x.a'), 'a', [{ targetExt: 'b' }])
    await q.idle()
    const statuses = ev.map(e => e.status)
    expect(statuses).toContain('running')
    expect(statuses[statuses.length - 1]).toBe('done')
  })

  it('cancels a queued task before it runs', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    r.register({
      directions: [['a', 'b']],
      async convert(_i, _t, _p, outputPath) {
        await new Promise(res => setTimeout(res, 30))
        writeFileSync(outputPath, 'x'); return { outputPath }
      }
    })
    const q = new TaskQueue(r, { concurrency: 1 })
    const id1 = q.add(join(d, 'a.a'), 'a', [{ targetExt: 'b' }])
    const id2 = q.add(join(d, 'b.a'), 'a', [{ targetExt: 'b' }])
    q.cancel(id2)
    await q.idle()
    expect(q.get(id1)!.status).toBe('done')
    expect(q.get(id2)!.status).toBe('canceled')
  })

  it('retries a failed task', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    let shouldFail = true
    r.register({
      directions: [['a', 'b']],
      async convert(_i, _t, _p, outputPath) {
        if (shouldFail) { shouldFail = false; throw new Error('once') }
        writeFileSync(outputPath, 'x'); return { outputPath }
      }
    })
    const q = new TaskQueue(r, { concurrency: 1 })
    const id = q.add(join(d, 'r.a'), 'a', [{ targetExt: 'b' }])
    await q.idle()
    expect(q.get(id)!.status).toBe('failed')
    q.retry(id)
    await q.idle()
    expect(q.get(id)!.status).toBe('done')
  })

  it('honors a runtime concurrency change', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    let active = 0, maxActive = 0
    r.register({
      directions: [['a', 'b']],
      async convert(_i, _t, _p, outputPath) {
        active++; maxActive = Math.max(maxActive, active)
        await new Promise(res => setTimeout(res, 20))
        active--; writeFileSync(outputPath, 'x')
        return { outputPath }
      }
    })
    const q = new TaskQueue(r, { concurrency: 1 })
    q.setConcurrency(3)
    for (let i = 0; i < 6; i++) {
      writeFileSync(join(d, `f${i}.a`), 'x')
      q.add(join(d, `f${i}.a`), 'a', [{ targetExt: 'b' }])
    }
    await q.idle()
    expect(maxActive).toBeGreaterThanOrEqual(2)
  })

  it('并发同源同 outDir 不互相覆盖（TOCTOU 预留）', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    const src = join(d, 'a.png'); writeFileSync(src, 'x')
    const seen: string[] = []
    let release!: () => void
    const gate = new Promise<void>(res => (release = res))
    r.register({
      directions: [['png', 'jpg']],
      async convert(_i, _t, _p, outputPath) {
        seen.push(outputPath)
        await gate                       // 两任务都挂起 → 并发窗口
        writeFileSync(outputPath, 'out')
        return { outputPath }
      }
    })
    const q = new TaskQueue(r, { concurrency: 2, outDir: d })
    q.add(src, 'png', [{ targetExt: 'jpg' }])
    q.add(src, 'png', [{ targetExt: 'jpg' }])
    await new Promise<void>(res => setTimeout(res, 30))
    expect(seen.length).toBe(2)
    release()
    await q.idle()
    expect(seen[0]).not.toBe(seen[1])
    expect([...seen].sort()).toEqual([join(d, 'a.jpg'), join(d, 'a_1.jpg')])
    expect(existsSync(join(d, 'a.jpg'))).toBe(true)
    expect(existsSync(join(d, 'a_1.jpg'))).toBe(true)
  })

  it('进度事件节流：101 次 fraction 只 emit 少量，done 始终发', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    r.register({
      directions: [['a', 'b']],
      async convert(_i, _t, _p, outputPath, onProgress) {
        for (let i = 0; i <= 100; i++) onProgress?.(i / 100)  // 101 次回调
        writeFileSync(outputPath, 'x')
        return { outputPath }
      }
    })
    const q = new TaskQueue(r, { concurrency: 1 })
    const ev: ProgressEvent[] = []
    q.on(e => ev.push(e))
    q.add(join(d, 'x.a'), 'a', [{ targetExt: 'b' }])
    await q.idle()
    const running = ev.filter(e => e.status === 'running')
    expect(running.length).toBeLessThan(60)   // 远小于 101（节流到约 50）
    expect(ev.some(e => e.status === 'done' && e.progress === 100)).toBe(true)
  })

  it('cancel 进行中任务触发 AbortSignal（杀进程的等价验证）', async () => {
    const r = new ConverterRegistry()
    const d = dir()
    let receivedSignal: AbortSignal | undefined
    r.register({
      directions: [['a', 'b']],
      async convert(_i, _t, _p, outputPath, _onProgress, signal): Promise<{ outputPath: string }> {
        receivedSignal = signal
        if (!signal) { writeFileSync(outputPath, 'x'); return { outputPath } }
        // 挂起直到 signal abort → reject（只 reject 不 resolve）
        return new Promise((_resolve, reject) => {
          if (signal!.aborted) return reject(new Error('aborted'))
          signal!.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
        })
      }
    })
    const q = new TaskQueue(r, { concurrency: 1 })
    const id = q.add(join(d, 'a.a'), 'a', [{ targetExt: 'b' }])
    await new Promise<void>(res => setTimeout(res, 30)) // 让它进入 running
    expect(q.get(id)!.status).toBe('running')
    expect(receivedSignal).toBeDefined()
    q.cancel(id)
    await q.idle()
    expect(q.get(id)!.status).toBe('canceled')
  })
})
