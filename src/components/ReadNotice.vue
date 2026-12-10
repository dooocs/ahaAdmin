<script setup lang="ts">
defineProps<{ title: string; detail?: string }>()
defineEmits<{ retry: [] }>()
</script>
<template>
  <section class="read-notice" role="status">
    <div><strong>{{ title }}</strong><details v-if="detail"><summary>技术详情</summary><p>{{ detail }}</p></details></div>
    <button type="button" @click="$emit('retry')">重新读取</button>
  </section>
</template>
