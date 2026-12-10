<script setup lang="ts">
import BrandMark from './BrandMark.vue'
import { useSupabase } from '../composables/useSupabase'
import { publicPages, type PublicPage } from '../navigation/workspace'

defineProps<{ activePage: PublicPage | null }>()
defineEmits<{ navigate: [page: PublicPage] }>()
const { isLoggedIn, authUser, authBusy, loginWithGithub, logout } = useSupabase()
</script>

<template>
  <aside class="board-side">
    <div class="mast-logo"><BrandMark /></div>
    <nav aria-label="工作台"><small>工作台</small>
      <button v-for="page in publicPages" :key="page.id"
        :aria-current="activePage === page.id ? 'page' : undefined"
        @click="$emit('navigate', page.id)">{{ page.label }}</button>
    </nav>
    <footer class="board-side-foot">
      <b>{{ isLoggedIn ? '站主' : '游客只读' }}</b>
      <button v-if="authUser" @click="logout">退出登录</button>
      <button v-else :disabled="authBusy" @click="loginWithGithub">{{ authBusy ? '正在登录…' : '站主登录' }}</button>
    </footer>
  </aside>
</template>
