<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ownerGroups, type OwnerTab } from '../navigation/workspace'

const props = defineProps<{
  owner: boolean
  tab: OwnerTab | null
  publicTitle: string
  isTest: boolean
  counts: Partial<Record<OwnerTab, number>>
}>()
const emit = defineEmits<{ navigate: [tab: OwnerTab]; environment: [test: boolean]; settings: [] }>()
const currentGroup = computed(() => ownerGroups.find(g => g.items.some(item => item.id === props.tab)))
const productionSite = computed(() => props.tab === 'site-release' || props.tab === 'live-content')
const header = ref<HTMLElement>()
watch(() => props.tab, () => {
  header.value?.querySelectorAll<HTMLElement>('.owner-groups [aria-pressed="true"], .owner-tabs [aria-current="page"]').forEach(button => {
    button.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
}, { flush: 'post' })
</script>

<template>
  <header ref="header" class="app-header">
    <div v-if="owner" class="owner-tools">
      <nav class="owner-groups" aria-label="站主管理">
        <button v-for="group in ownerGroups" :key="group.label" :aria-pressed="currentGroup === group"
          @click="currentGroup !== group && emit('navigate', group.items[0].id)">{{ group.label }}</button>
      </nav>
      <div class="header-settings">
        <select aria-label="管理环境" :disabled="productionSite" :title="productionSite ? '当前查看正式站点' : '切换管理环境'"
          :value="!productionSite && isTest ? 'test' : 'prod'"
          @change="emit('environment', ($event.target as HTMLSelectElement).value === 'test')">
          <option value="prod">生产</option><option value="test">测试</option>
        </select>
        <button @click="emit('settings')">设置</button>
      </div>
    </div>
    <div class="board-mast">
      <nav v-if="owner && currentGroup" class="owner-tabs" :aria-label="currentGroup.label + '功能'">
        <button v-for="item in currentGroup.items" :key="item.id" :aria-current="tab === item.id ? 'page' : undefined"
          @click="emit('navigate', item.id)">{{ item.label }}<small v-if="counts[item.id]">{{ counts[item.id] }}</small></button>
      </nav>
      <span v-else>管理后台 <i>/</i> {{ publicTitle }}</span>
      <span class="date-stamp">北京时间 · UTC+8</span>
    </div>
  </header>
</template>
