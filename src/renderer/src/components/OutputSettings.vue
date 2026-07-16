<script setup lang="ts">
import { ref, watch } from 'vue'
import { useTasksStore } from '../stores/tasks'

const store = useTasksStore()

// 'same' = 输出到源文件同目录；'pick' = 指定目录（单选互斥）
const mode = ref<'same' | 'pick'>(store.outDir === null ? 'same' : 'pick')

watch(mode, async (m) => {
  if (m === 'same') {
    await store.useSameDir()
    return
  }
  // 选「指定目录」：弹窗选目录；若取消则回退到「同目录」，保证单选语义
  const picked = await store.chooseOutDir()
  if (!picked) {
    await store.useSameDir()
    mode.value = 'same'
  }
})

// 「更改…」按钮：重新选目录（不改 mode，取消则保留原目录）
async function repick(): Promise<void> {
  await store.chooseOutDir()
}
</script>

<template>
  <div class="panel">
    <h3>输出设置</h3>
    <label><input type="radio" name="outdir" value="same" v-model="mode" /> 同目录（与源文件放一起）</label>
    <label><input type="radio" name="outdir" value="pick" v-model="mode" /> 指定目录</label>
    <div v-if="mode === 'pick'" class="outdir-box">
      <span v-if="store.outDir" class="outdir-path" :title="store.outDir">📁 {{ store.outDir }}</span>
      <span v-else class="outdir-empty">未选择目录</span>
      <button type="button" class="link" @click="repick">更改…</button>
    </div>
    <label class="row">
      并发数
      <select :value="store.concurrency" @change="store.setConcurrency(Number(($event.target as HTMLSelectElement).value))">
        <option v-for="n in [1, 2, 3, 4, 6, 8]" :key="n" :value="n">{{ n }}</option>
      </select>
    </label>
    <label class="row">
      <input type="checkbox" :checked="store.overwrite" @change="store.setOverwrite(($event.target as HTMLInputElement).checked)" />
      覆盖同名文件
    </label>
    <label class="row">
      <input type="checkbox" :checked="store.openDirAfter" @change="store.openDirAfter = ($event.target as HTMLInputElement).checked" />
      全部转完打开输出目录
    </label>
  </div>
</template>

<style scoped>
.panel {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
h3 {
  margin: 0 0 0.25rem;
  font-size: 0.95rem;
}
label {
  font-size: 0.85rem;
  display: flex;
  gap: 0.35rem;
  align-items: center;
}
label.row {
  justify-content: space-between;
}
.outdir-box {
  margin-top: 0.25rem;
  padding: 0.4rem 0.5rem;
  background: #f4f6f9;
  border: 1px solid #e1e6ec;
  border-radius: 6px;
  font-size: 0.78rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.outdir-path {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: #1f2733;
  font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
}
.outdir-empty {
  flex: 1;
  color: #97a1ae;
}
.link {
  border: none;
  background: none;
  color: #2f6fed;
  font-size: 0.75rem;
  padding: 0;
  cursor: pointer;
}
.link:hover {
  text-decoration: underline;
}
select {
  font: inherit;
}
</style>
