<script setup lang="ts">
import { defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { useSupabase } from './composables/useSupabase'
import PublicBoard from './pages/PublicBoard.vue'

const OwnerWorkspace = defineAsyncComponent(() => import('./OwnerWorkspace.vue'))
const { isLoggedIn, setupAuthListener } = useSupabase()
const tab = ref('')
let unsubscribe: (() => void) | undefined
onMounted(() => { unsubscribe = setupAuthListener() })
onUnmounted(() => unsubscribe?.())
watch(isLoggedIn, owner => { if (!owner) tab.value = '' })
</script>

<template>
  <OwnerWorkspace v-if="isLoggedIn && tab" :initial-tab="tab" @overview="tab = ''" />
  <PublicBoard v-else @manage="tab = $event" />
</template>
