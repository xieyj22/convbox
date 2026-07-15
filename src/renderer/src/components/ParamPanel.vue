<script setup lang="ts">
import { ref, watch } from 'vue'
import { api } from '../ipc'
import { recommendTarget } from '../recommend'
import type { TargetSpec } from '../../../core/types'

const props = defineProps<{ sourceExt: string | null }>()
const emit = defineEmits<{ (e: 'apply', targets: TargetSpec[]): void }>()

const supported = ref<string[]>([])
const chosen = ref<string[]>([])
const quality = ref(80)
const scale = ref<number | null>(null)

watch(
  () => props.sourceExt,
  async (ext) => {
    if (!ext) return
    supported.value = await api.supportedTargets(ext)
    const rec = recommendTarget(ext, supported.value)
    chosen.value = rec ? [rec] : []
  },
  { immediate: true }
)

function toggle(ext: string): void {
  const i = chosen.value.indexOf(ext)
  if (i >= 0) chosen.value.splice(i, 1)
  else chosen.value.push(ext)
}

function apply(): void {
  const targets: TargetSpec[] = chosen.value.map((targetExt) => ({
    targetExt,
    params: { quality: quality.value, scale: scale.value ?? undefined }
  }))
  emit('apply', targets)
}
</script>

<template>
  <div class="panel" v-if="sourceExt">
    <h3>目标格式 ({{ sourceExt }})</h3>
    <div class="formats">
      <label v-for="ext in supported" :key="ext">
        <input type="checkbox" :checked="chosen.includes(ext)" @change="toggle(ext)" /> {{ ext }}
      </label>
    </div>
    <label class="row">质量 (1–100) <input type="number" min="1" max="100" v-model.number="quality" /></label>
    <label class="row">
      缩放 (倍, 0.1–4)
      <input
        type="number"
        step="0.1"
        min="0.1"
        max="4"
        :value="scale ?? ''"
        @input="scale = Number(($event.target as HTMLInputElement).value) || null"
      />
    </label>
    <button @click="apply">应用到待转换文件</button>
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
.formats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
label {
  font-size: 0.85rem;
  display: flex;
  gap: 0.25rem;
  align-items: center;
}
label.row {
  justify-content: space-between;
}
button {
  margin-top: 0.25rem;
  align-self: flex-start;
}
</style>
