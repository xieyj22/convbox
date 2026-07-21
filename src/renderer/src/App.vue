<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch } from 'vue'
import DropZone from './components/DropZone.vue'
import TaskList from './components/TaskList.vue'
import OutputSettings from './components/OutputSettings.vue'
import FormatsPanel from './components/FormatsPanel.vue'
import ParamPanel from './components/ParamPanel.vue'
import FolderReviewModal from './components/FolderReviewModal.vue'
import { useTasksStore } from './stores/tasks'
import { api } from './ipc'
import { filterSupportedFiles, hasMixedExts } from './drop-filter'
import type { TargetSpec, Task } from '../../core/types'
import type { FileEntry } from '../../shared/api'

const store = useTasksStore()
const pending = ref<{ path: string; ext: string }[]>([])
const sourceExt = computed(() => pending.value[0]?.ext ?? null)

// 审阅队列：文件夹 或 混合类型文件，一次开一个，多余的排队
type ReviewItem = { folder: string } | { entries: FileEntry[] }
const review = ref<ReviewItem | null>(null)
const reviewQueue = ref<ReviewItem[]>([])

// toast（完成提示）
const toastMsg = ref<string | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null
function showToast(msg: string): void {
  toastMsg.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = null }, 4000)
}

// 整体进度 / ETA
const now = ref(Date.now())
let tickTimer: ReturnType<typeof setInterval> | null = null
const batchStart = ref<number | null>(null)

const totals = computed(() => {
  const c = store.tasks
  return {
    total: c.length,
    done: c.filter((t) => t.status === 'done').length,
    failed: c.filter((t) => t.status === 'failed').length,
    running: c.filter((t) => t.status === 'running').length,
    queued: c.filter((t) => t.status === 'queued').length
  }
})
const overallPct = computed(() => (totals.value.total ? Math.round(store.tasks.reduce((s, t) => s + t.progress, 0) / totals.value.total) : 0))
const etaText = computed(() => {
  const { done, running, queued } = totals.value
  if (!batchStart.value || running + queued === 0) return ''
  if (done === 0) return '估算中…'
  const elapsed = (now.value - batchStart.value) / 1000
  const remaining = running + queued
  const etaSec = Math.max(0, (remaining * elapsed) / done)
  if (etaSec < 60) return `约剩 ${Math.ceil(etaSec)} 秒`
  return `约剩 ${Math.ceil(etaSec / 60)} 分钟`
})

onMounted(() => store.init())
onUnmounted(() => {
  store.dispose()
  if (tickTimer) clearInterval(tickTimer)
})

// 跑批期间每秒滴答（驱动 ETA），空闲不跑
watch(() => totals.value.running, (n) => {
  if (n > 0 && !batchStart.value) batchStart.value = Date.now()
  if (n > 0 && !tickTimer) tickTimer = setInterval(() => { now.value = Date.now() }, 1000)
  else if (n === 0 && tickTimer) { clearInterval(tickTimer); tickTimer = null }
})
watch(() => store.tasks.length, (n) => { if (n === 0) batchStart.value = null })

// 批次完成检测：状态签名变化时检查（不在每条进度上触发）
const prevAllTerminal = ref(false)
watch(
  () => store.tasks.map((t) => t.status).join(','),
  () => {
    if (store.tasks.length === 0) { prevAllTerminal.value = false; return }
    const allTerminal = store.tasks.every((t) => ['done', 'failed', 'canceled'].includes(t.status))
    if (allTerminal && !prevAllTerminal.value) {
      const { done, failed } = totals.value
      showToast(`完成：${done} 项成功${failed ? `，${failed} 项失败` : ''}`)
      if (store.openDirAfter && done > 0) {
        const t = store.tasks.find((x) => x.status === 'done')
        if (t) void store.openOutputDir(dirOfTask(t))
      }
    }
    prevAllTerminal.value = allTerminal
  }
)

function dirOfTask(task: Task): string {
  const p = task.outputs[0] ?? task.inputPath
  const seg = p.replace(/\\/g, '/').split('/')
  seg.pop()
  return seg.join('/') || p
}

// 整窗拖拽：根 div 接收 drag/drop（带计数器稳定高亮）
const dragCounter = ref(0)
const dragging = computed(() => dragCounter.value > 0)
function extOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}
function basename(p: string): string {
  const seg = p.split(/[\\/]/)
  return seg[seg.length - 1] || p
}
async function addDroppedPaths(paths: string[]): Promise<void> {
  if (!paths.length) return
  const { files, folders } = await api.classifyPaths(paths)
  const candidates = files.map((fp) => ({ path: fp, ext: extOf(basename(fp)) }))
  // 按 ext 去重查询支持目标，避免逐文件 N 次 IPC（与 DropZone 共用 helper）
  const ok = await filterSupportedFiles(candidates, (ext) => api.supportedTargets(ext))
  if (ok.length || folders.length) onPathsReady({ files: ok, folders })
}
function onDragEnter(ev: DragEvent): void {
  ev.preventDefault()
  dragCounter.value++
}
function onDragLeave(ev: DragEvent): void {
  ev.preventDefault()
  dragCounter.value = Math.max(0, dragCounter.value - 1)
}
async function onDropGlobal(ev: DragEvent): Promise<void> {
  ev.preventDefault()
  dragCounter.value = 0
  const paths: string[] = []
  for (const f of ev.dataTransfer?.files ?? []) {
    const path = (f as unknown as { path: string }).path
    if (path) paths.push(path)
  }
  await addDroppedPaths(paths)
}

function onPathsReady(payload: { files: { path: string; ext: string }[]; folders: string[] }): void {
  let queued = false
  if (payload.files.length) {
    if (hasMixedExts(payload.files)) {
      // 混合类型文件 → 按类型审阅弹窗（per-type 批量选目标，与文件夹同款），而非单类型 ParamPanel
      reviewQueue.value.push({
        entries: payload.files.map((f) => ({ path: f.path, name: basename(f.path), size: 0, ext: f.ext }))
      })
      queued = true
    } else {
      // 单类型：保持原 ParamPanel 流（所选目标套用到全部文件）
      pending.value.push(...payload.files)
    }
  }
  for (const f of payload.folders) {
    reviewQueue.value.push({ folder: f })
    queued = true
  }
  if (queued && !review.value) openNextReview()
}
function openNextReview(): void {
  review.value = reviewQueue.value.shift() ?? null
}
async function onReviewDone(items: { path: string; ext: string; targets: string[] }[] | null): Promise<void> {
  if (items && items.length) await store.addReviewed(items)
  openNextReview()
}

function onApply(targets: TargetSpec[]): void {
  if (targets.length) {
    void store.addFiles(pending.value, targets)
    pending.value = []
  }
}
</script>

<template>
  <div class="app" @dragenter="onDragEnter" @dragover.prevent @dragleave="onDragLeave" @drop="onDropGlobal">
    <header>
      <h1>ConvBox</h1>
      <div class="head-actions">
        <button @click="store.togglePause()">{{ store.paused ? '继续' : '暂停' }}</button>
      </div>
    </header>
    <main>
      <aside class="left">
        <FormatsPanel />
        <OutputSettings />
        <ParamPanel :source-ext="sourceExt" @apply="onApply" />
      </aside>
      <section class="right">
        <DropZone @paths-ready="onPathsReady" />
        <TaskList />
        <FolderReviewModal
          v-if="review"
          :folder="'folder' in review ? review.folder : undefined"
          :entries="'entries' in review ? review.entries : undefined"
          @review-done="onReviewDone"
        />
      </section>
    </main>
    <footer>
      <div class="overall-bar" v-if="totals.total">
        <div class="overall-fill" :class="{ done: totals.running + totals.queued === 0 }" :style="{ width: overallPct + '%' }"></div>
      </div>
      <span class="foot-text">
        {{ totals.done }}/{{ totals.total }} 完成 · {{ totals.running }} 进行 · {{ totals.queued }} 排队
        <span v-if="etaText"> · {{ etaText }}</span>
      </span>
    </footer>
    <transition name="toast">
      <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
    </transition>
    <div v-if="dragging" class="drop-overlay"><span>松开即可添加文件或文件夹</span></div>
  </div>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100vh;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid #eee;
}
header h1 {
  font-size: 1.1rem;
  margin: 0;
}
main {
  flex: 1;
  display: grid;
  grid-template-columns: 240px 1fr;
  gap: 1rem;
  padding: 1rem;
  min-height: 0;
}
.left {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  overflow: auto;
}
.right {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-height: 0;
}
footer {
  padding: 0.5rem 1rem;
  border-top: 1px solid #eee;
  font-size: 0.8rem;
  color: #6b7480;
  display: flex;
  align-items: center;
  gap: 0.6rem;
}
.overall-bar {
  flex: 1;
  height: 6px;
  background: #eceff3;
  border-radius: 6px;
  overflow: hidden;
}
.overall-fill {
  height: 100%;
  background: #2f6fed;
  transition: width 0.3s;
}
.overall-fill.done {
  background: #2bb673;
}
.foot-text {
  white-space: nowrap;
}
.drop-overlay {
  position: fixed;
  inset: 0;
  background: rgba(47, 111, 237, 0.12);
  border: 3px dashed #2f6fed;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  z-index: 70;
}
.drop-overlay span {
  background: #2f6fed;
  color: #fff;
  padding: 0.6rem 1.2rem;
  border-radius: 8px;
  font-size: 0.9rem;
}
.toast {
  position: fixed;
  top: 1rem;
  left: 50%;
  transform: translateX(-50%);
  background: #1f2733;
  color: #fff;
  padding: 0.6rem 1.1rem;
  border-radius: 8px;
  font-size: 0.85rem;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
  z-index: 60;
}
.toast-enter-active, .toast-leave-active {
  transition: opacity 0.25s, transform 0.25s;
}
.toast-enter-from, .toast-leave-to {
  opacity: 0;
  transform: translate(-50%, -8px);
}
</style>
