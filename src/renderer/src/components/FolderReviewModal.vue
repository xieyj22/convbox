<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { api } from '../ipc'
import { recommendTarget } from '../recommend'
import { groupCheckedCounts } from '../grouping'
import type { FileEntry } from '../../../shared/api'

const props = defineProps<{ folder?: string; entries?: FileEntry[] }>()
const emit = defineEmits<{
  (e: 'review-done', items: { path: string; ext: string; targets: string[] }[] | null): void
}>()

const recursive = ref(false)
const loading = ref(false)
const entries = ref<FileEntry[]>([])
const supported = ref<Record<string, string[]>>({}) // ext -> 支持的目标
// 每文件可多目标（默认 [推荐]）；批量条按类型多选后批量覆盖
const targets = ref<Record<string, string[]>>({})
const checked = ref<Set<string>>(new Set())
const bulkSel = ref<Record<string, string[]>>({}) // ext -> 批量选中的多目标

const basname = computed(() => {
  const f = props.folder
  if (!f) return '混合文件'
  const seg = f.split(/[\\/]/)
  return seg[seg.length - 1] || f
})

const supportedEntries = computed(() => entries.value.filter((e) => (supported.value[e.ext] ?? []).length > 0))
const unsupportedEntries = computed(() => entries.value.filter((e) => (supported.value[e.ext] ?? []).length === 0))
const checkedCount = computed(() => supportedEntries.value.filter((e) => checked.value.has(e.path)).length)

// count = 该类型「已勾选」的文件数，随勾选实时变化（取消一个 png：14 → 13）。
// ext 行的出现条件仍是「有受支持文件」，全部未勾选时显示 (0)，避免行闪烁消失。
const groups = computed(() => groupCheckedCounts(supportedEntries.value, checked.value))

const q = ref('')
const shownSupported = computed(() => {
  const s = q.value.trim().toLowerCase()
  return s ? supportedEntries.value.filter((e) => e.name.toLowerCase().includes(s)) : supportedEntries.value
})
const shownUnsupported = computed(() => {
  const s = q.value.trim().toLowerCase()
  return s ? unsupportedEntries.value.filter((e) => e.name.toLowerCase().includes(s)) : unsupportedEntries.value
})

function defaultFor(ext: string): string[] {
  const sup = supported.value[ext] ?? []
  const rec = recommendTarget(ext, sup)
  return rec ? [rec] : sup.slice(0, 1)
}

async function load(): Promise<void> {
  loading.value = true
  try {
    // entries 预构建（混合文件拖入）时直接用，跳过 listFiles
    const list = props.entries ?? await api.listFiles(props.folder!, recursive.value)
    for (const e of list) {
      if (!supported.value[e.ext]) {
        supported.value = { ...supported.value, [e.ext]: await api.supportedTargets(e.ext) }
      }
    }
    const prevChecked = new Set(checked.value)
    const prevTargets = { ...targets.value }
    const firstLoad = Object.keys(prevTargets).length === 0
    entries.value = list
    const nextChecked = new Set<string>()
    const nextTargets: Record<string, string[]> = {}
    for (const e of list) {
      if ((supported.value[e.ext] ?? []).length === 0) continue
      nextTargets[e.path] = prevTargets[e.path] ?? defaultFor(e.ext)
      if (firstLoad || prevChecked.has(e.path)) nextChecked.add(e.path)
    }
    checked.value = nextChecked
    targets.value = nextTargets
    const nextBulk: Record<string, string[]> = {}
    for (const g of groups.value) {
      nextBulk[g.ext] = bulkSel.value[g.ext] ?? defaultFor(g.ext)
    }
    bulkSel.value = nextBulk
  } finally {
    loading.value = false
  }
}

// folder/entries 变化即重载；recursive 仅对文件夹模式有意义，单独监听避免 entries 模式误触发
watch(() => [props.folder, props.entries], load, { immediate: true })
watch(() => recursive.value, () => {
  if (props.folder) load()
})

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
// 改主目标（单）；多目标由批量条"应用"设置
function setPrimary(path: string, ev: Event): void {
  const v = (ev.target as HTMLSelectElement).value
  targets.value = { ...targets.value, [path]: [v] }
}
function toggleBulk(ext: string, t: string): void {
  const cur = new Set(bulkSel.value[ext] ?? [])
  if (cur.has(t)) cur.delete(t); else cur.add(t)
  const arr = (supported.value[ext] ?? []).filter((x) => cur.has(x)) // 保持显示顺序
  bulkSel.value = { ...bulkSel.value, [ext]: arr }
}
function bulkApply(ext: string): void {
  const sel = bulkSel.value[ext] ?? []
  if (!sel.length) return
  const next = { ...targets.value }
  for (const e of supportedEntries.value) {
    if (e.ext === ext && checked.value.has(e.path)) next[e.path] = [...sel]
  }
  targets.value = next
}
function submit(): void {
  const items = supportedEntries.value
    .filter((e) => checked.value.has(e.path))
    .map((e) => ({ path: e.path, ext: e.ext, targets: targets.value[e.path] ?? [] }))
    .filter((it) => it.targets.length > 0)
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
        <label class="rec" v-if="folder"><input type="checkbox" v-model="recursive" /> 包含子目录</label>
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
          <span class="tgt">
            <select :value="targets[e.path]?.[0]" @change="setPrimary(e.path, $event)">
              <option v-for="t in supported[e.ext]" :key="t" :value="t">{{ t }}</option>
            </select>
            <span class="more" v-if="(targets[e.path]?.length ?? 0) > 1" :title="`还有 ${targets[e.path].length - 1} 个目标`">+{{ targets[e.path].length - 1 }}</span>
          </span>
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
        <span class="bulk-label">按类型批量（多选目标 → 应用到已勾选）：</span>
        <span class="bulk-item" v-for="g in groups" :key="g.ext">
          <span class="bulk-ext">{{ g.ext }}({{ g.count }})</span>
          <label v-for="t in supported[g.ext]" :key="t">
            <input type="checkbox" :checked="bulkSel[g.ext]?.includes(t)" @change="toggleBulk(g.ext, t)" /> {{ t }}
          </label>
          <button :disabled="!g.count" @click="bulkApply(g.ext)">应用</button>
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
  width: min(760px, 92vw);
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
  grid-template-columns: auto 1fr auto 130px;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 1rem;
  font-size: 0.85rem;
}
.row:hover { background: #f7f9fc; }
.row .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row .size { font-size: 0.72rem; color: #97a1ae; }
.row .tgt { display: flex; align-items: center; gap: 0.3rem; }
.row .tgt select { font-size: 0.8rem; max-width: 90px; }
.row .more {
  font-size: 0.68rem;
  background: #eef4ff;
  color: #2f6fed;
  border-radius: 8px;
  padding: 0.05rem 0.35rem;
}
.row.unsupported { color: #b6bdc7; }
.row.unsupported .badge { font-size: 0.7rem; }
.empty { text-align: center; color: #97a1ae; padding: 2rem; }
.loading { flex: 1; display: flex; align-items: center; justify-content: center; color: #97a1ae; }
.bulk {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  align-items: center;
  padding: 0.5rem 1rem;
  border-top: 1px solid #f2f2f2;
  font-size: 0.78rem;
  background: #fafbfc;
}
.bulk-label { color: #5b6675; width: 100%; }
.bulk-item { display: inline-flex; align-items: center; gap: 0.3rem; flex-wrap: wrap; }
.bulk-ext { font-weight: 600; color: #1f2733; margin-right: 0.15rem; }
.bulk-item label { display: inline-flex; align-items: center; gap: 0.15rem; }
.bulk-item button { font-size: 0.72rem; padding: 0.1rem 0.45rem; margin-left: 0.2rem; }
.bulk-item button:disabled { opacity: 0.5; cursor: not-allowed; }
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
