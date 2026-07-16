<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { api } from '../ipc'
import { recommendTarget } from '../recommend'
import type { TargetSpec, ConversionParams } from '../../../core/types'

const props = defineProps<{ sourceExt: string | null }>()
const emit = defineEmits<{ (e: 'apply', targets: TargetSpec[]): void }>()

const supported = ref<string[]>([])
const chosen = ref<string[]>([])

// image params
const quality = ref(80)
const scale = ref<number | null>(null)
// video params
const crf = ref(23)
const resolution = ref<number | null>(null)
const audioBitrate = ref('128k')
// audio params
const bitrate = ref('192k')
const sampleRate = ref<number | null>(null)

const domain = computed<'image' | 'video' | 'audio' | 'doc' | null>(() => {
  const e = props.sourceExt?.replace(/^\./, '').toLowerCase() ?? ''
  if (['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff', 'bmp', 'svg'].includes(e)) return 'image'
  if (['mp4', 'mkv', 'mov', 'avi', 'ts', 'flv', 'webm'].includes(e)) return 'video'
  if (['mp3', 'wav', 'm4a', 'flac', 'ogg', 'opus', 'aac'].includes(e)) return 'audio'
  if (['md', 'html', 'docx', 'epub', 'rtf', 'txt', 'latex'].includes(e)) return 'doc'
  return null
})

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

function buildParams(): ConversionParams | undefined {
  switch (domain.value) {
    case 'image':
      return { quality: quality.value, scale: scale.value ?? undefined }
    case 'video':
      return { crf: crf.value, resolution: resolution.value ?? undefined, audioBitrate: audioBitrate.value }
    case 'audio':
      return { bitrate: bitrate.value, sampleRate: sampleRate.value ?? undefined }
    default:
      return undefined
  }
}

function apply(): void {
  const params = buildParams()
  const targets: TargetSpec[] = chosen.value.map((targetExt) => ({ targetExt, params }))
  emit('apply', targets)
}
</script>

<template>
  <div class="panel" v-if="sourceExt">
    <h3>目标格式 <span class="sub-h">{{ sourceExt }}</span></h3>
    <div class="formats">
      <label v-for="ext in supported" :key="ext">
        <input type="checkbox" :checked="chosen.includes(ext)" @change="toggle(ext)" /> {{ ext }}
      </label>
    </div>

    <template v-if="domain === 'image'">
      <label class="row">质量 (1–100) <input type="number" min="1" max="100" v-model.number="quality" /></label>
      <label class="row">
        缩放 (倍, 0.1–4)
        <input type="number" step="0.1" min="0.1" max="4" :value="scale ?? ''" @input="scale = Number(($event.target as HTMLInputElement).value) || null" />
      </label>
    </template>
    <template v-else-if="domain === 'video'">
      <label class="row">CRF (0–51, 越小越清) <input type="number" min="0" max="51" v-model.number="crf" /></label>
      <label class="row">
        宽度 (px, 留空=原宽)
        <input type="number" step="2" min="2" :value="resolution ?? ''" @input="resolution = Number(($event.target as HTMLInputElement).value) || null" />
      </label>
      <label class="row">音频码率 <input type="text" v-model="audioBitrate" placeholder="128k" /></label>
    </template>
    <template v-else-if="domain === 'audio'">
      <label class="row">码率 <input type="text" v-model="bitrate" placeholder="192k" /></label>
      <label class="row">
        采样率 (Hz, 留空=原值)
        <input type="number" step="100" min="8000" :value="sampleRate ?? ''" @input="sampleRate = Number(($event.target as HTMLInputElement).value) || null" />
      </label>
    </template>
    <p v-else-if="domain === 'doc'" class="hint">文档转换无额外参数</p>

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
  display: flex;
  gap: 0.4rem;
  align-items: baseline;
}
.sub-h {
  font-size: 0.7rem;
  font-weight: 400;
  color: #97a1ae;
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
.hint {
  font-size: 0.78rem;
  color: #97a1ae;
  margin: 0.25rem 0;
}
button {
  margin-top: 0.25rem;
  align-self: flex-start;
}
</style>
