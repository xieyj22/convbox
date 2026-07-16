<script setup lang="ts">
import type { Task } from '../../../core/types'

defineProps<{ task: Task }>()
defineEmits<{
  (e: 'retry', id: string): void
  (e: 'cancel', id: string): void
  (e: 'open-dir', dir: string): void
}>()

const STATUS_TEXT: Record<string, string> = {
  queued: '排队中',
  running: '转换中',
  done: '完成',
  failed: '失败',
  canceled: '已取消'
}

function name(p: string): string {
  const seg = p.replace(/\\/g, '/').split('/')
  return seg[seg.length - 1] || p
}
// 输出目录：优先产物所在目录，否则源文件所在目录
function outDirOf(task: Task): string {
  const p = task.outputs[0] ?? task.inputPath
  const seg = p.replace(/\\/g, '/').split('/')
  seg.pop()
  return seg.join('/') || p
}
</script>

<template>
  <div class="row" :class="task.status">
    <div class="name" :title="task.inputPath">{{ name(task.inputPath) }}</div>
    <div class="targets">→ {{ task.targets.map(t => t.targetExt).join(' + ') }}</div>
    <div class="bar"><div class="fill" :style="{ width: task.progress + '%' }"></div></div>
    <div class="status">
      {{ STATUS_TEXT[task.status] }}{{ task.status === 'running' ? ' ' + task.progress + '%' : '' }}
    </div>
    <div class="actions">
      <button v-if="task.status === 'done'" @click="$emit('open-dir', outDirOf(task))">打开目录</button>
      <button v-if="task.status === 'failed'" @click="$emit('retry', task.id)">重试</button>
      <button v-if="task.status === 'queued' || task.status === 'running'" @click="$emit('cancel', task.id)">取消</button>
    </div>
    <div v-if="task.status === 'failed' && task.error" class="err">{{ task.error }}</div>
  </div>
</template>

<style scoped>
.row {
  display: grid;
  grid-template-columns: 1fr 90px 1fr 90px auto;
  gap: 0.5rem;
  align-items: center;
  padding: 0.5rem 0.25rem;
  border-bottom: 1px solid #eee;
}
.row.failed {
  color: #c0392b;
}
.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bar {
  background: #eceff3;
  border-radius: 6px;
  height: 8px;
  overflow: hidden;
}
.fill {
  background: #2f6fed;
  height: 100%;
  transition: width 0.2s;
}
.row.done .fill {
  background: #2bb673;
}
.status {
  font-size: 0.8rem;
  color: #6b7480;
}
.actions {
  display: flex;
  gap: 0.25rem;
}
.actions button {
  font-size: 0.75rem;
  padding: 0.2rem 0.5rem;
  border: 1px solid #d5dbe3;
  background: #f4f6f9;
  border-radius: 6px;
  cursor: pointer;
}
.actions button:hover {
  border-color: #2f6fed;
  color: #2f6fed;
}
.err {
  grid-column: 1 / -1;
  font-size: 0.75rem;
  color: #c0392b;
  padding: 0.15rem 0 0.4rem;
}
</style>
