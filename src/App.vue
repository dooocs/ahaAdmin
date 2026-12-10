<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import AppHeader from './components/AppHeader.vue'
import AppSidebar from './components/AppSidebar.vue'
import AppToast from './components/AppToast.vue'
import { useSettings } from './composables/useSettings'
import { useSupabase } from './composables/useSupabase'
import { useToast } from './composables/useToast'
import { publicPages, type OwnerTab, type PublicPage } from './navigation/workspace'
import PublicBoard from './pages/PublicBoard.vue'

const OwnerWorkspace = defineAsyncComponent(() => import('./OwnerWorkspace.vue'))
const SettingsModal = defineAsyncComponent(() => import('./components/SettingsModal.vue'))
const { isLoggedIn, setupAuthListener } = useSupabase()
const { settings, loadSettings, saveSettings, setEnv } = useSettings()
const { showToast } = useToast()
const publicPage = ref<PublicPage>('overview')
const ownerTab = ref<OwnerTab | null>(null)
const showPublicBoard = computed(() => !isLoggedIn.value || !ownerTab.value || ownerTab.value === 'live-content')
const boardPage = computed<PublicPage>({
  get: () => ownerTab.value === 'live-content' ? 'published' : publicPage.value,
  set: value => { publicPage.value = value },
})
const counts = ref<Partial<Record<OwnerTab, number>>>({})
const showSettings = ref(false)
const settingsRevision = ref(0)
const publicTitle = computed(() => publicPages.find(p => p.id === publicPage.value)!.label)
let unsubscribe: (() => void) | undefined
onMounted(() => { unsubscribe = setupAuthListener() })
onUnmounted(() => unsubscribe?.())

watch(isLoggedIn, owner => {
  if (owner) loadSettings()
  else {
    ownerTab.value = null
    counts.value = {}
    showSettings.value = false
  }
}, { immediate: true, flush: 'sync' })

function openPublic(page: PublicPage) {
  publicPage.value = page
  ownerTab.value = null
}
function updateEnvironment(test: boolean) {
  if (!isLoggedIn.value || settings.isTest === test) return
  setEnv(test)
  counts.value = {}
  settingsRevision.value++
  showToast('已切换至' + (test ? '测试' : '生产') + '环境')
}
function applySettings() {
  saveSettings()
  showSettings.value = false
  counts.value = {}
  settingsRevision.value++
}
</script>

<template>
  <div class="editorial">
    <AppSidebar :active-page="ownerTab ? null : publicPage" @navigate="openPublic" />
    <div class="board-frame">
      <AppHeader :owner="isLoggedIn" :tab="ownerTab" :public-title="publicTitle"
        :counts="counts" :is-test="settings.isTest" @navigate="ownerTab = $event"
        @environment="updateEnvironment" @settings="showSettings = true" />
      <main class="board-main" :class="{ 'management-view': !showPublicBoard }">
        <KeepAlive>
          <PublicBoard v-if="showPublicBoard" v-model:page="boardPage" />
        </KeepAlive>
        <Suspense v-if="!showPublicBoard">
          <OwnerWorkspace :key="settingsRevision" v-model:tab="ownerTab" @count="(tab, count) => counts[tab] = count" />
          <template #fallback><p role="status" class="board-note">正在打开管理页面…</p></template>
        </Suspense>
      </main>
    </div>
    <SettingsModal v-if="isLoggedIn && showSettings" :show="true" @close="showSettings = false" @save="applySettings" />
    <AppToast />
  </div>
</template>
