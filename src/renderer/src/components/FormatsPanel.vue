<script setup lang="ts">
const GROUPS = [
  { name: '图片', src: ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tiff', 'bmp'], dst: ['jpg', 'png', 'webp', 'avif', 'gif', 'tiff'] },
  { name: '视频', src: ['mp4', 'mkv', 'mov', 'avi', 'ts'], dst: ['mp4', 'mkv', 'mov', 'avi', 'ts'] },
  { name: '音频', src: ['mp3', 'wav', 'm4a', 'flac'], dst: ['mp3', 'wav', 'm4a', 'flac'] },
  { name: '文档', src: ['md', 'html', 'docx', 'epub', 'rtf', 'txt', 'latex'], dst: ['md', 'html', 'docx', 'epub', 'rtf', 'txt', 'latex'] }
]
</script>

<template>
  <div class="panel">
    <h3>支持格式 <span class="sub-h">v1</span></h3>
    <div class="group" v-for="g in GROUPS" :key="g.name">
      <span class="gname">{{ g.name }}</span>
      <span v-for="f in g.dst" :key="f" class="chip">{{ f }}</span>
    </div>
  </div>
</template>

<style scoped>
.panel {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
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
.group {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  align-items: center;
}
.gname {
  font-size: 0.72rem;
  color: #6b7480;
  width: 2.5rem;
}
.chip {
  font-size: 0.75rem;
  padding: 0.15rem 0.45rem;
  border-radius: 10px;
  background: #eef1f5;
  color: #3a4452;
}
</style>
