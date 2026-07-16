import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '../ipc'
import type { Task, TargetSpec } from '../../../core/types'
import { defaultParams } from '../defaults'

export const useTasksStore = defineStore('tasks', () => {
  const tasks = ref<Task[]>([])
  const paused = ref(false)
  const concurrency = ref(3)
  const outDir = ref<string | null>(null) // null = same directory as source
  const overwrite = ref(false)
  const openDirAfter = ref(true)
  let off: (() => void) | null = null

  async function init(): Promise<void> {
    tasks.value = await api.snapshot()
    off = api.onProgress(e => {
      const t = tasks.value.find(x => x.id === e.taskId)
      if (!t) return
      t.status = e.status
      t.progress = e.progress
      t.outputs = e.outputs
      if (e.error) t.error = e.error
    })
  }

  function dispose(): void {
    off?.()
    off = null
  }

  async function addFiles(files: { path: string; ext: string }[], targets: TargetSpec[]): Promise<void> {
    for (const f of files) await api.addTask(f.path, f.ext, targets)
    tasks.value = await api.snapshot()
  }

  async function addReviewed(items: { path: string; ext: string; targetExt: string }[]): Promise<void> {
    for (const it of items) {
      await api.addTask(it.path, it.ext, [{ targetExt: it.targetExt, params: defaultParams(it.ext) }])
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
    useSameDir
  }
})
