<script setup lang="ts">
import { ref } from 'vue'
import { api } from '../ipc'

const emit = defineEmits<{
  (e: 'files-dropped', files: { path: string; ext: string }[]): void
}>()

const dragging = ref(false)
const showChoice = ref(false)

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

function onClick(): void {
  showChoice.value = true
}
async function pickFiles(): Promise<void> {
  showChoice.value = false
  const paths = await api.pickFiles()
  await addFiles(paths.map((p) => ({ path: p, ext: extOf(basename(p)) })))
}
async function pickFolder(): Promise<void> {
  showChoice.value = false
  const paths = await api.pickFolder()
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
  <div class="wrap">
    <div
      class="dropzone"
      :class="{ active: dragging }"
      @drop="onDrop"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @click="onClick"
    >
      <div class="hint">＋ 拖入 或 点击选择</div>
      <div class="sub">支持：图片 · 视频 · 音频 · 文档（见左侧"支持格式"）</div>
    </div>

    <div v-if="showChoice" class="overlay" @click.self="showChoice = false">
      <div class="popover" role="dialog" aria-label="选择文件或文件夹">
        <button class="big" @click="pickFiles">📄 选择文件</button>
        <button class="big" @click="pickFolder">📁 选择文件夹</button>
        <button class="cancel" @click="showChoice = false">取消</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.wrap {
  position: relative;
}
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
.overlay {
  position: absolute;
  inset: 0;
  background: rgba(31, 39, 51, 0.35);
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.popover {
  background: #fff;
  border-radius: 10px;
  padding: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.18);
  min-width: 180px;
}
.big {
  font-size: 0.95rem;
  padding: 0.6rem 1rem;
  border: 1px solid #e1e6ec;
  background: #f4f6f9;
  border-radius: 8px;
  cursor: pointer;
  text-align: left;
}
.big:hover {
  background: #eef4ff;
  border-color: #2f6fed;
  color: #2f6fed;
}
.cancel {
  font-size: 0.8rem;
  padding: 0.35rem;
  border: none;
  background: none;
  color: #97a1ae;
  cursor: pointer;
}
</style>
