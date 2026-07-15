<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import DropZone from './components/DropZone.vue'
import TaskList from './components/TaskList.vue'
import OutputSettings from './components/OutputSettings.vue'
import FormatsPanel from './components/FormatsPanel.vue'
import ParamPanel from './components/ParamPanel.vue'
import { useTasksStore } from './stores/tasks'
import type { TargetSpec } from '../../core/types'

const store = useTasksStore()
const pending = ref<{ path: string; ext: string }[]>([])
const sourceExt = computed(() => pending.value[0]?.ext ?? null)

onMounted(() => store.init())
onUnmounted(() => store.dispose())

function onFiles(files: { path: string; ext: string }[]): void {
  pending.value.push(...files)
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
        <DropZone @files-dropped="onFiles" />
        <TaskList />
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
