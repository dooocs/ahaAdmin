<script setup lang="ts">
import { computed } from 'vue'
import BrandMark from './BrandMark.vue'
import { useSupabase } from '../composables/useSupabase'
import { isPublicPage, type PageId, type Section } from '../navigation/workspace'

const props = defineProps<{ section: Section; active: PageId; counts: Partial<Record<PageId, number>>; isTest: boolean }>()
const emit = defineEmits<{ navigate: [page: PageId]; environment: [test: boolean]; settings: [] }>()
const { isLoggedIn, authUser, authBusy, loginWithGithub, logout } = useSupabase()
const items = computed(() => props.section.items.filter(item => isLoggedIn.value || isPublicPage(item.id)))
const productionSite = computed(() => props.active === 'published' || props.active === 'site-release')
</script>

<template>
  <aside class="board-side">
    <div class="mast-logo"><BrandMark /></div>
    <nav :aria-label="section.label + '明细'">
      <button v-for="item in items" :key="item.id" type="button"
        :aria-current="active === item.id ? 'page' : undefined"
        @click="emit('navigate', item.id)">{{ item.label }}<small v-if="counts[item.id]">{{ counts[item.id] }}</small></button>
    </nav>
    <footer class="board-side-foot">
      <div v-if="isLoggedIn" class="account-tools">
        <select aria-label="管理环境" :disabled="productionSite" :title="productionSite ? '当前查看正式站点' : '切换管理环境'"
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
