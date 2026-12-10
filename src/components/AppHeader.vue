<script setup lang="ts">
defineProps<{ section: string; dates: string[]; editable: boolean }>()
const date = defineModel<string>('date', { required: true })
</script>

<template>
  <header class="app-header">
    <div class="location"><span>工作台</span><i aria-hidden="true">/</i><b>{{ section }}</b></div>
    <div class="calendar-control">
      <svg width="15" height="15" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/></svg>
      <select v-if="editable" v-model="date" aria-label="业务日（北京时间）"><option v-for="d in dates" :key="d" :value="d">{{ d }}</option></select>
      <time v-else :datetime="dates[0]">{{ dates[0] }}</time>
    </div>
  </header>
</template>
