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
</script>

<template>
  <div class="panel">
    <h3>输出设置</h3>
    <label><input type="radio" name="outdir" value="same" v-model="mode" /> 同目录</label>
    <label><input type="radio" name="outdir" value="pick" v-model="mode" /> 指定目录</label>
    <div v-if="store.outDir" class="path">{{ store.outDir }}</div>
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
.path {
  font-size: 0.7rem;
  color: #97a1ae;
  word-break: break-all;
}
select {
  font: inherit;
}
</style>
