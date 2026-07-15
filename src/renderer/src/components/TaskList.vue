<script setup lang="ts">
import TaskRow from './TaskRow.vue'
import { useTasksStore } from '../stores/tasks'

const store = useTasksStore()
</script>

<template>
  <div class="list">
    <TaskRow
      v-for="t in store.tasks"
      :key="t.id"
      :task="t"
      @retry="store.retry"
      @cancel="store.cancel"
    />
    <div v-if="store.tasks.length === 0" class="empty">还没有任务</div>
  </div>
</template>

<style scoped>
.list {
  flex: 1;
  overflow: auto;
}
.empty {
  color: #9aa4b2;
  padding: 2rem;
  text-align: center;
}
</style>
