<script setup lang="ts">
import { ref } from 'vue'
import { api } from '../ipc'

const emit = defineEmits<{
  (e: 'files-dropped', files: { path: string; ext: string }[]): void
}>()

const dragging = ref(false)

function extOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
}
function basename(p: string): string {
  const seg = p.split(/[\\/]/)
  return seg[seg.length - 1] || p
}

// 过滤出支持的源文件后发出（拖入与点击选择共用）
async function addFiles(files: { path: string; ext: string }[]): Promise<void> {
  const ok: { path: string; ext: string }[] = []
  for (const f of files) {
    const supported = await api.supportedTargets(f.ext)
    if (supported.length > 0) ok.push(f)
  }
  if (ok.length) emit('files-dropped', ok)
}

async function onDrop(ev: DragEvent): Promise<void> {
  ev.preventDefault()
  dragging.value = false
  const pairs: { path: string; ext: string }[] = []
  for (const f of ev.dataTransfer?.files ?? []) {
    const path = (f as unknown as { path: string }).path
    if (path) pairs.push({ path, ext: extOf(f.name) })
  }
  await addFiles(pairs)
}

async function onClick(): Promise<void> {
  const paths = await api.pickPaths()
  await addFiles(paths.map((p) => ({ path: p, ext: extOf(basename(p)) })))
}

function onDragOver(ev: DragEvent): void {
  ev.preventDefault()
  dragging.value = true
}
function onDragLeave(): void {
  dragging.value = false
}
</script>

<template>
  <div
    class="dropzone"
    :class="{ active: dragging }"
    @drop="onDrop"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @click="onClick"
  >
    <div class="hint">＋ 拖入 或 点击选择 文件 / 文件夹</div>
    <div class="sub">支持：图片 · 视频 · 音频 · 文档（见左侧"支持格式"）</div>
  </div>
</template>

<style scoped>
.dropzone {
  border: 2px dashed #9aa4b2;
  border-radius: 12px;
  padding: 3rem 1rem;
  text-align: center;
  color: #5b6675;
  background: #fafbfc;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}
.dropzone:hover {
  border-color: #6b7480;
}
.dropzone.active {
  border-color: #2f6fed;
  background: #eef4ff;
  color: #2f6fed;
}
.hint {
  font-size: 1.1rem;
  font-weight: 600;
}
.sub {
  font-size: 0.8rem;
  margin-top: 0.5rem;
  color: #97a1ae;
}
</style>
