<script setup lang="ts">
import { computed } from 'vue'
import TaskRow from './TaskRow.vue'
import { useTasksStore } from '../stores/tasks'

const store = useTasksStore()
const doneCount = computed(() => store.tasks.filter((t) => t.status === 'done').length)
</script>

<template>
  <div class="list">
    <div class="toolbar" v-if="store.tasks.length">
      <span class="cnt">{{ doneCount }}/{{ store.tasks.length }} 完成</span>
      <span class="spacer"></span>
      <button @click="store.clearCompleted()">清空已完成</button>
      <button @click="store.clearAll()">清空全部</button>
    </div>
    <TaskRow
      v-for="t in store.tasks"
      :key="t.id"
      :task="t"
      @retry="store.retry"
      @cancel="store.cancel"
      @open-dir="store.openOutputDir"
    />
    <div v-if="store.tasks.length === 0" class="empty">还没有任务</div>
  </div>
</template>

<style scoped>
.list {
  flex: 1;
  overflow: auto;
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0.25rem;
  border-bottom: 1px solid #eee;
  font-size: 0.78rem;
}
.cnt {
  color: #5b6675;
}
.spacer {
  flex: 1;
}
.toolbar button {
  font-size: 0.75rem;
  padding: 0.2rem 0.5rem;
  border: 1px solid #d5dbe3;
  background: #f4f6f9;
  border-radius: 6px;
  cursor: pointer;
}
.toolbar button:hover {
  border-color: #2f6fed;
  color: #2f6fed;
}
.empty {
  color: #9aa4b2;
  padding: 2rem;
  text-align: center;
}
</style>
