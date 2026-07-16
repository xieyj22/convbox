import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { api } from '../ipc'
import type { Task, TargetSpec } from '../../../core/types'
import { defaultParams } from '../defaults'

const LS_KEY = 'convbox.settings'
interface SavedSettings {
  concurrency: number
  outDir: string | null
  overwrite: boolean
  openDirAfter: boolean
}
function loadSettings(): Partial<SavedSettings> {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) ?? '{}')
  } catch {
    return {}
  }
}

export const useTasksStore = defineStore('tasks', () => {
  const saved = loadSettings()
  const tasks = ref<Task[]>([])
  const paused = ref(false)
  const concurrency = ref(saved.concurrency ?? 3)
  const outDir = ref<string | null>(saved.outDir ?? null) // null = same directory as source
  const overwrite = ref(saved.overwrite ?? false)
  const openDirAfter = ref(saved.openDirAfter ?? true)
  let off: (() => void) | null = null

  function persist(): void {
    try {
      localStorage.setItem(
        LS_KEY,
        JSON.stringify({
          concurrency: concurrency.value,
          outDir: outDir.value,
          overwrite: overwrite.value,
          openDirAfter: openDirAfter.value
        })
      )
    } catch {
      /* quota / disabled — ignore */
    }
  }
  // 任一设置变更即持久化
  watch([concurrency, outDir, overwrite, openDirAfter], persist)

  async function init(): Promise<void> {
    tasks.value = await api.snapshot()
    off = api.onProgress((e) => {
      const t = tasks.value.find((x) => x.id === e.taskId)
      if (!t) return
      t.status = e.status
      t.progress = e.progress
      t.outputs = e.outputs
      if (e.error) t.error = e.error
    })
    // 把持久化的设置同步到 main 队列（顺带修"并发数显示与实际不符"：main 默认 cpus-1，现按持久化值同步）
    await api.setConcurrency(concurrency.value)
    if (outDir.value) await api.setOutDir(outDir.value)
    await api.setOverwrite(overwrite.value)
  }

  function dispose(): void {
    off?.()
    off = null
  }

  async function addFiles(files: { path: string; ext: string }[], targets: TargetSpec[]): Promise<void> {
    for (const f of files) await api.addTask(f.path, f.ext, targets)
    tasks.value = await api.snapshot()
  }

  async function addReviewed(items: { path: string; ext: string; targets: string[] }[]): Promise<void> {
    for (const it of items) {
      const params = defaultParams(it.ext)
      await api.addTask(it.path, it.ext, it.targets.map((t) => ({ targetExt: t, params })))
    }
    tasks.value = await api.snapshot()
  }

  async function refresh(): Promise<void> {
    tasks.value = await api.snapshot()
  }
  async function cancel(id: string): Promise<void> {
    await api.cancel(id)
    await refresh()
  }
  async function retry(id: string): Promise<void> {
    await api.retry(id)
    await refresh()
  }
  async function togglePause(): Promise<void> {
    paused.value = !paused.value
    if (paused.value) await api.pause()
    else await api.resume()
  }
  async function setConcurrency(n: number): Promise<void> {
    concurrency.value = n
    await api.setConcurrency(n)
  }
  async function setOverwrite(v: boolean): Promise<void> {
    overwrite.value = v
    await api.setOverwrite(v)
  }
  async function chooseOutDir(): Promise<boolean> {
    const d = await api.chooseDirectory()
    if (d) {
      outDir.value = d
      await api.setOutDir(d)
      return true
    }
    return false
  }
  async function useSameDir(): Promise<void> {
    outDir.value = null
    await api.setOutDir(undefined)
  }

  async function openOutputDir(dir: string): Promise<void> {
    await api.openPath(dir)
  }
  async function clearCompleted(): Promise<void> {
    await api.clearTerminal()
    await refresh()
  }
  async function clearAll(): Promise<void> {
    await api.clearAll()
    await refresh()
  }

  return {
    tasks,
    paused,
    concurrency,
    outDir,
    overwrite,
    openDirAfter,
    init,
    dispose,
    addFiles,
    addReviewed,
    cancel,
    retry,
    togglePause,
    setConcurrency,
    setOverwrite,
    chooseOutDir,
    useSameDir,
    openOutputDir,
    clearCompleted,
    clearAll
  }
})
