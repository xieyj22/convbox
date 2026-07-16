<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import DropZone from './components/DropZone.vue'
import TaskList from './components/TaskList.vue'
import OutputSettings from './components/OutputSettings.vue'
import FormatsPanel from './components/FormatsPanel.vue'
import ParamPanel from './components/ParamPanel.vue'
import FolderReviewModal from './components/FolderReviewModal.vue'
import { useTasksStore } from './stores/tasks'
import type { TargetSpec } from '../../core/types'

const store = useTasksStore()
const pending = ref<{ path: string; ext: string }[]>([])
const sourceExt = computed(() => pending.value[0]?.ext ?? null)

// 文件夹审阅：一次开一个，多余的排队
const reviewFolder = ref<string | null>(null)
const folderQueue = ref<string[]>([])

onMounted(() => store.init())
onUnmounted(() => store.dispose())

function onPathsReady(payload: { files: { path: string; ext: string }[]; folders: string[] }): void {
  if (payload.files.length) pending.value.push(...payload.files)
  if (payload.folders.length) {
    folderQueue.value.push(...payload.folders)
    if (!reviewFolder.value) openNextFolder()
  }
}
function openNextFolder(): void {
  reviewFolder.value = folderQueue.value.shift() ?? null
}
async function onReviewDone(items: { path: string; ext: string; targetExt: string }[] | null): Promise<void> {
  if (items && items.length) await store.addReviewed(items)
  openNextFolder()
}

function onApply(targets: TargetSpec[]): void {
  if (targets.length) {
    void store.addFiles(pending.value, targets)
    pending.value = []
  }
}

const summary = computed(() => {
  const c = store.tasks
  return (
    `${c.length} 任务 · ` +
    `${c.filter((t) => t.status === 'done').length} 完成 · ` +
    `${c.filter((t) => t.status === 'running').length} 进行 · ` +
    `${c.filter((t) => t.status === 'queued').length} 排队`
  )
})
</script>

<template>
  <div class="app">
    <header>
      <h1>ConvBox</h1>
      <button @click="store.togglePause()">{{ store.paused ? '继续' : '暂停' }}</button>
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
          v-if="reviewFolder"
          :folder="reviewFolder"
          @review-done="onReviewDone"
        />
      </section>
    </main>
    <footer>{{ summary }}</footer>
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
}
</style>
