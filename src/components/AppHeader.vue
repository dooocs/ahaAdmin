<script setup lang="ts">
import { sections, type Section } from '../navigation/workspace'

defineProps<{ active: Section['id'] }>()
defineEmits<{ select: [section: Section] }>()
</script>

<template>
  <header class="app-header">
    <nav class="stage-nav" aria-label="主导航">
      <button v-for="section in sections" :key="section.id" type="button"
        :aria-current="active === section.id ? 'true' : undefined"
        @click="$emit('select', section)">{{ section.label }}</button>
    </nav>
  </header>
</template>
