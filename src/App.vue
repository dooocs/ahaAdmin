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
const logDate = ref('')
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
function readPageLink() {
  const params = new URLSearchParams(location.search)
  const id = params.get('page')
  const item = sections.find(s => s.items.some(item => item.id === id))?.items.find(item => item.id === id)
  active.value = item && (isPublicPage(item.id) || isLoggedIn.value) ? item.id : 'overview'
  const day = params.get('date')
  date.value = day && dates.includes(day) ? day : today
  logDate.value = active.value === 'octp-logs' && day && dates.includes(day) ? day : ''
}
function writePageLink(replace = false) {
  const url = new URL(location.href)
  if (active.value === 'overview') url.searchParams.delete('page')
  else url.searchParams.set('page', active.value)
  const day = active.value === 'octp-logs' ? logDate.value : publicPage.value ? date.value : ''
  if (day && day !== today) url.searchParams.set('date', day)
  else url.searchParams.delete('date')
  if (url.href !== location.href) {
    if (replace) history.replaceState(null, '', url)
    else history.pushState(null, '', url)
  }
}
onMounted(() => {
  readPageLink()
  unsubscribe = setupAuthListener()
  window.addEventListener('popstate', readPageLink)
})
onUnmounted(() => {
  unsubscribe?.()
  window.removeEventListener('popstate', readPageLink)
})

watch(isLoggedIn, owner => {
  if (owner) {
    loadSettings()
    readPageLink()
  }
  else {
    if (!isPublicPage(active.value)) active.value = section.value.items[0].id
    counts.value = {}
    showSettings.value = false
  }
}, { immediate: true, flush: 'sync' })

function navigate(page: PageId, day = '') {
  if (isPublicPage(page) || isLoggedIn.value) {
    logDate.value = day
    active.value = page
    writePageLink()
  }
}
function viewCollectionLog(day: string) {
  if (!isLoggedIn.value) return
  navigate('octp-logs', day)
}

function selectDate(day: string) {
  date.value = day
  writePageLink(true)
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
    <AppHeader :section="section.label" :dates="dates" :editable="!!publicPage" :date="date" @update:date="selectDate" />
    <AppSidebar :section="section" :active="active" :counts="counts" :is-test="settings.isTest"
      @navigate="navigate" @environment="updateEnvironment" @settings="showSettings = true" />
    <main class="board-main" :class="{ 'management-view': ownerTab }">
      <KeepAlive>
        <PublicBoard v-if="publicPage" :page="publicPage" :date="date" :today="today" @collection-log="viewCollectionLog" @update:page="navigate" />
      </KeepAlive>
      <Suspense v-if="ownerTab">
        <OwnerWorkspace :key="settingsRevision" :tab="ownerTab" :log-date="logDate" @update:tab="navigate" @published="navigate('published')"
          @count="(tab, count) => counts[tab] = count" />
        <template #fallback><p role="status" class="board-note">正在打开管理页面…</p></template>
      </Suspense>
    </main>
    <SettingsModal v-if="isLoggedIn && showSettings" :show="true" @close="showSettings = false" @save="applySettings" />
    <AppToast />
  </div>
</template>
