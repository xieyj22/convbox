<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { api } from '../ipc'
import { recommendTarget } from '../recommend'
import type { FileEntry } from '../../../shared/api'

const props = defineProps<{ folder: string }>()
const emit = defineEmits<{
  (e: 'review-done', items: { path: string; ext: string; targetExt: string }[] | null): void
}>()

const recursive = ref(false)
const loading = ref(false)
const entries = ref<FileEntry[]>([])
const supported = ref<Record<string, string[]>>({}) // ext -> 支持的目标
const target = ref<Record<string, string>>({})      // path -> 选中的目标
const checked = ref<Set<string>>(new Set())
const bulkTarget = ref<Record<string, string>>({})  // ext -> 批量选中的目标

const basname = computed(() => {
  const seg = props.folder.split(/[\\/]/)
  return seg[seg.length - 1] || props.folder
})

const supportedEntries = computed(() => entries.value.filter((e) => (supported.value[e.ext] ?? []).length > 0))
const unsupportedEntries = computed(() => entries.value.filter((e) => (supported.value[e.ext] ?? []).length === 0))
const checkedCount = computed(() => supportedEntries.value.filter((e) => checked.value.has(e.path)).length)

// 按源类型分组（供批量条），只含有支持目标的 ext
const groups = computed(() => {
  const m = new Map<string, number>()
  for (const e of supportedEntries.value) m.set(e.ext, (m.get(e.ext) ?? 0) + 1)
  return Array.from(m, ([ext, count]) => ({ ext, count }))
})

// 搜索（仅过滤展示；全选/批量仍作用于全集）
const q = ref('')
const shownSupported = computed(() => {
  const s = q.value.trim().toLowerCase()
  return s ? supportedEntries.value.filter((e) => e.name.toLowerCase().includes(s)) : supportedEntries.value
})
const shownUnsupported = computed(() => {
  const s = q.value.trim().toLowerCase()
  return s ? unsupportedEntries.value.filter((e) => e.name.toLowerCase().includes(s)) : unsupportedEntries.value
})

async function load(): Promise<void> {
  loading.value = true
  try {
    const list = await api.listFiles(props.folder, recursive.value)
    // 缓存每种 ext 的支持目标
    for (const e of list) {
      if (!supported.value[e.ext]) {
        supported.value = { ...supported.value, [e.ext]: await api.supportedTargets(e.ext) }
      }
    }
    const prevChecked = new Set(checked.value)
    const prevTarget = { ...target.value }
    const firstLoad = Object.keys(prevTarget).length === 0
    entries.value = list
    // 按 path 恢复：首次加载默认全选；切递归时保留原勾选与目标
    const nextChecked = new Set<string>()
    const nextTarget: Record<string, string> = {}
    for (const e of list) {
      const sup = supported.value[e.ext] ?? []
      if (sup.length === 0) continue
      nextTarget[e.path] = prevTarget[e.path] ?? recommendTarget(e.ext, sup) ?? sup[0]
      if (firstLoad || prevChecked.has(e.path)) nextChecked.add(e.path)
    }
    checked.value = nextChecked
    target.value = nextTarget
    // 批量条默认值：保留已选，否则跟随各组首个推荐
    const nextBulk: Record<string, string> = {}
    for (const g of groups.value) {
      const sup = supported.value[g.ext] ?? []
      nextBulk[g.ext] = bulkTarget.value[g.ext] ?? recommendTarget(g.ext, sup) ?? sup[0]
    }
    bulkTarget.value = nextBulk
  } finally {
    loading.value = false
  }
}

watch(() => [props.folder, recursive.value], load, { immediate: true })

function toggle(path: string): void {
  const s = new Set(checked.value)
  if (s.has(path)) s.delete(path); else s.add(path)
  checked.value = s
}
function selectAll(): void {
  checked.value = new Set(supportedEntries.value.map((e) => e.path))
}
function selectNone(): void {
  checked.value = new Set()
}
function bulkApply(ext: string): void {
  const t = bulkTarget.value[ext]
  if (!t) return
  const next = { ...target.value }
  for (const e of supportedEntries.value) {
    if (e.ext === ext && checked.value.has(e.path)) next[e.path] = t
  }
  target.value = next
}
function submit(): void {
  const items = supportedEntries.value
    .filter((e) => checked.value.has(e.path))
    .map((e) => ({ path: e.path, ext: e.ext, targetExt: target.value[e.path] }))
  emit('review-done', items)
}
function cancel(): void {
  emit('review-done', null)
}
</script>

<template>
  <div class="overlay" @click.self="cancel">
    <div class="modal" role="dialog" :aria-label="`审阅 ${basname}`">
      <header>
        <h2>审阅 {{ basname }}</h2>
        <label class="rec"><input type="checkbox" v-model="recursive" /> 包含子目录</label>
      </header>

      <div class="toolbar">
        <button @click="selectAll">全选</button>
        <button @click="selectNone">全不选</button>
        <input class="search" v-model="q" placeholder="搜索文件名…" />
        <span class="count">已选 {{ checkedCount }} / 可转 {{ supportedEntries.length }}</span>
      </div>

      <div class="list" v-if="!loading">
        <div class="row" v-for="e in shownSupported" :key="e.path">
          <input type="checkbox" :checked="checked.has(e.path)" @change="toggle(e.path)" />
          <span class="name" :title="e.path">{{ e.name }}</span>
          <span class="size">{{ e.size < 1024 ? e.size + 'B' : (e.size / 1024).toFixed(0) + 'KB' }}</span>
          <select v-model="target[e.path]">
            <option v-for="t in supported[e.ext]" :key="t" :value="t">{{ t }}</option>
          </select>
        </div>
        <div class="row unsupported" v-for="e in shownUnsupported" :key="e.path">
          <input type="checkbox" disabled />
          <span class="name" :title="e.path">{{ e.name }}</span>
          <span class="badge">不支持</span>
        </div>
        <p v-if="!entries.length" class="empty">无支持的文件</p>
        <p v-else-if="!shownSupported.length && !shownUnsupported.length" class="empty">无匹配文件</p>
      </div>
      <div class="loading" v-else>读取中…</div>

      <div class="bulk" v-if="groups.length">
        <span class="bulk-label">按类型批量：</span>
        <span class="bulk-item" v-for="g in groups" :key="g.ext">
          所有 {{ g.ext }}({{ g.count }}) →
          <select v-model="bulkTarget[g.ext]">
            <option v-for="t in supported[g.ext]" :key="t" :value="t">{{ t }}</option>
          </select>
          <button @click="bulkApply(g.ext)">应用</button>
        </span>
      </div>

      <footer>
        <button class="cancel" @click="cancel">取消</button>
        <button class="primary" :disabled="!checkedCount" @click="submit">
          添加 {{ checkedCount }} 项到队列
        </button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  background: rgba(31, 39, 51, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 50;
}
.modal {
  background: #fff;
  border-radius: 12px;
  width: min(720px, 92vw);
  max-height: 84vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.25);
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.85rem 1rem;
  border-bottom: 1px solid #eee;
}
header h2 { font-size: 1rem; margin: 0; }
.rec { font-size: 0.82rem; color: #5b6675; }
.toolbar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  border-bottom: 1px solid #f2f2f2;
}
.toolbar button { font-size: 0.8rem; padding: 0.2rem 0.5rem; }
.toolbar .search { flex: 1; min-width: 60px; font-size: 0.8rem; padding: 0.2rem 0.5rem; border: 1px solid #d5dbe3; border-radius: 6px; }
.count { font-size: 0.78rem; color: #97a1ae; white-space: nowrap; }
.list { flex: 1; overflow: auto; padding: 0.25rem 0; }
.row {
  display: grid;
  grid-template-columns: auto 1fr auto 110px;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 1rem;
  font-size: 0.85rem;
}
.row:hover { background: #f7f9fc; }
.row .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row .size { font-size: 0.72rem; color: #97a1ae; }
.row.unsupported { color: #b6bdc7; }
.row.unsupported .badge { font-size: 0.7rem; }
.empty { text-align: center; color: #97a1ae; padding: 2rem; }
.loading { flex: 1; display: flex; align-items: center; justify-content: center; color: #97a1ae; }
.bulk {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  padding: 0.5rem 1rem;
  border-top: 1px solid #f2f2f2;
  font-size: 0.78rem;
  background: #fafbfc;
}
.bulk-label { color: #5b6675; }
.bulk-item { display: inline-flex; align-items: center; gap: 0.25rem; }
.bulk-item select { font-size: 0.78rem; }
.bulk-item button { font-size: 0.72rem; padding: 0.1rem 0.4rem; }
footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  border-top: 1px solid #eee;
}
footer button { padding: 0.45rem 1rem; border-radius: 8px; cursor: pointer; }
.cancel { background: #f4f6f9; border: 1px solid #e1e6ec; }
.primary { background: #2f6fed; color: #fff; border: none; }
.primary:disabled { background: #aab7d6; cursor: not-allowed; }
</style>
