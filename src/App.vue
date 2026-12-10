<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import AppHeader from './components/AppHeader.vue'
import AppSidebar from './components/AppSidebar.vue'
import AppToast from './components/AppToast.vue'
import { useSettings } from './composables/useSettings'
import { useSupabase } from './composables/useSupabase'
import { useToast } from './composables/useToast'
import { sections, isPublicPage, type PageId, type OwnerTab } from './navigation/workspace'
import PublicBoard from './pages/PublicBoard.vue'

const OwnerWorkspace = defineAsyncComponent(() => import('./OwnerWorkspace.vue'))
const SettingsModal = defineAsyncComponent(() => import('./components/SettingsModal.vue'))
const { isLoggedIn, setupAuthListener } = useSupabase()
const { settings, loadSettings, saveSettings, setEnv } = useSettings()
const { showToast } = useToast()
const active = ref<PageId>('overview')
const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
const dates = Array.from({ length: 7 }, (_, offset) => new Date(Date.parse(today) - offset * 86400_000).toISOString().slice(0, 10))
const date = ref(today)
const section = computed(() => sections.find(s => s.items.some(item => item.id === active.value))!)
const publicPage = computed(() => isPublicPage(active.value) ? active.value : null)
const ownerTab = computed(() => isLoggedIn.value && !isPublicPage(active.value) ? active.value : null)
const counts = ref<Partial<Record<OwnerTab, number>>>({})
const showSettings = ref(false)
const settingsRevision = ref(0)
let unsubscribe: (() => void) | undefined
onMounted(() => { unsubscribe = setupAuthListener() })
onUnmounted(() => unsubscribe?.())

watch(isLoggedIn, owner => {
  if (owner) loadSettings()
  else {
    if (!isPublicPage(active.value)) active.value = section.value.items[0].id
    counts.value = {}
    showSettings.value = false
  }
}, { immediate: true, flush: 'sync' })

function navigate(page: PageId) {
  if (isPublicPage(page) || isLoggedIn.value) active.value = page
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
    <AppHeader :section="section.label" :dates="dates" :editable="!!publicPage" v-model:date="date" />
    <AppSidebar :section="section" :active="active" :counts="counts" :is-test="settings.isTest"
      @navigate="navigate" @environment="updateEnvironment" @settings="showSettings = true" />
    <main class="board-main" :class="{ 'management-view': ownerTab }">
      <KeepAlive>
        <PublicBoard v-if="publicPage" :page="publicPage" :date="date" :today="today" @update:page="navigate" />
      </KeepAlive>
      <Suspense v-if="ownerTab">
        <OwnerWorkspace :key="settingsRevision" :tab="ownerTab" @update:tab="navigate"
          @count="(tab, count) => counts[tab] = count" />
        <template #fallback><p role="status" class="board-note">正在打开管理页面…</p></template>
      </Suspense>
    </main>
    <SettingsModal v-if="isLoggedIn && showSettings" :show="true" @close="showSettings = false" @save="applySettings" />
    <AppToast />
  </div>
</template>
