<script setup lang="ts">
import { computed } from 'vue'
import BrandMark from './BrandMark.vue'
import { useSupabase } from '../composables/useSupabase'
import { sections, isPublicPage, sectionLanding, type PageId, type Section } from '../navigation/workspace'

const props = defineProps<{ section: Section; active: PageId; counts: Partial<Record<PageId, number>>; isTest: boolean }>()
const emit = defineEmits<{ navigate: [page: PageId]; environment: [test: boolean]; settings: [] }>()
const { isLoggedIn, authUser, authBusy, loginWithGithub, logout } = useSupabase()
const items = computed(() => props.section.items.filter(item => isLoggedIn.value || isPublicPage(item.id)))
const productionSite = computed(() => props.active === 'published' || props.active === 'site-release' || props.active === 'daily-review' || props.active === 'octp-sources')
const icons: Record<Section['id'], string> = {
  dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  collect: 'M4 13l3-8h10l3 8v6H4z M4 13h5l1 3h4l1-3h5',
  process: 'M4 7h16M4 17h16 M9 4v6M15 14v6',
  display: 'M3 4h18v13H3z M8 21h8M12 17v4',
  operations: 'M2 12h5l3-7 4 14 3-7h5',
}
</script>

<template>
  <aside class="board-side">
    <div class="mast-logo"><BrandMark /></div>
    <nav class="stage-list" aria-label="主导航">
      <button v-for="group in sections" :key="group.id" type="button"
        :aria-current="group.id === section.id ? 'true' : undefined"
        @click="(group.id !== section.id || group.id === 'collect') && emit('navigate', sectionLanding(group, isLoggedIn))">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path :d="icons[group.id]" /></svg>
        {{ group.label }}
      </button>
    </nav>
    <div class="menu-caption">{{ section.label }}明细</div>
    <nav class="detail-links" :aria-label="section.label + '明细'">
      <button v-for="item in items" :key="item.id" type="button"
        :aria-current="active === item.id ? 'page' : undefined"
        @click="emit('navigate', item.id)">{{ item.label }}<small v-if="counts[item.id]">{{ counts[item.id] }}</small></button>
    </nav>
    <footer class="board-side-foot">
      <div v-if="isLoggedIn" class="account-tools">
        <select aria-label="管理环境" :disabled="productionSite" :title="active === 'octp-sources' ? '当前查看生产采集配置' : productionSite ? '当前查看正式站点' : '切换管理环境'"
          :value="!productionSite && isTest ? 'test' : 'prod'"
          @change="emit('environment', ($event.target as HTMLSelectElement).value === 'test')">
          <option value="prod">生产</option><option value="test">测试</option>
        </select>
        <button @click="emit('settings')">设置</button>
      </div>
      <div class="account-row">
        <b>{{ isLoggedIn ? '站主' : '游客只读' }}</b>
        <button v-if="authUser" @click="logout">退出登录</button>
        <button v-else :disabled="authBusy" @click="loginWithGithub">{{ authBusy ? '正在登录…' : '站主登录' }}</button>
      </div>
    </footer>
  </aside>
</template>
