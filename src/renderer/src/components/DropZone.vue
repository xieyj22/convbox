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

async function onDrop(ev: DragEvent): Promise<void> {
  ev.preventDefault()
  dragging.value = false
  const files: { path: string; ext: string }[] = []
  for (const f of ev.dataTransfer?.files ?? []) {
    const ext = extOf(f.name)
    const supported = await api.supportedTargets(ext)
    if (supported.length === 0) continue // unsupported source — skip
    // Electron exposes the absolute path on File objects
    const path = (f as unknown as { path: string }).path
    if (path) files.push({ path, ext })
  }
  if (files.length) emit('files-dropped', files)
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
  >
    <div class="hint">＋ 拖入图片 / 文件夹到这里</div>
    <div class="sub">支持：jpg · png · webp · avif · gif · tiff · bmp</div>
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
  transition: border-color 0.15s, background 0.15s;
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
