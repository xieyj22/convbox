<script setup lang="ts">
// MVP 范围：仅图片。v1 加入音频/视频/文档后此处扩展。
const READABLE = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tiff', 'bmp']
const WRITABLE = ['jpg', 'png', 'webp', 'avif', 'gif', 'tiff']
</script>

<template>
  <div class="panel">
    <h3>支持格式 <span class="sub-h">MVP · 图片</span></h3>
    <div class="group">
      <span class="tag tag-src">可读取</span>
      <span v-for="f in READABLE" :key="f" class="chip">{{ f }}</span>
    </div>
    <div class="group">
      <span class="tag tag-dst">可输出</span>
      <span v-for="f in WRITABLE" :key="f" class="chip chip-dst">{{ f }}</span>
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
  align-items: baseline;
  gap: 0.4rem;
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
.tag {
  font-size: 0.7rem;
  padding: 0.1rem 0.4rem;
  border-radius: 4px;
  color: #fff;
}
.tag-src {
  background: #6b7480;
}
.tag-dst {
  background: #2f6fed;
}
.chip {
  font-size: 0.75rem;
  padding: 0.15rem 0.45rem;
  border-radius: 10px;
  background: #eef1f5;
  color: #3a4452;
}
.chip-dst {
  background: #e7efff;
  color: #2f6fed;
}
</style>
