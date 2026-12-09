<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useSupabase } from '@/composables/useSupabase'
import { useSettings } from '@/composables/useSettings'
import { useToast } from '@/composables/useToast'

import AppSidebar from '@/components/AppSidebar.vue'
import AppToast from '@/components/AppToast.vue'
import LoginScreen from '@/components/LoginScreen.vue'
import SettingsModal from '@/components/SettingsModal.vue'

import DailyBreakPage from '@/pages/DailyBreakPage.vue'
import { readAdminRoute, adminHref } from '@/lib/adminRoute'
import OpsCenterPage from '@/pages/OpsCenterPage.vue'
import OctopusConfigsPage from '@/pages/OctopusConfigsPage.vue'
import OctopusObservationsPage from '@/pages/OctopusObservationsPage.vue'
import OctopusLogsPage from '@/pages/OctopusLogsPage.vue'
import OctopusPipelinesPage from '@/pages/OctopusPipelinesPage.vue'
import RawItemsPage from '@/pages/RawItemsPage.vue'
import ProcessedItemsPage from '@/pages/ProcessedItemsPage.vue'
import ItemsContentPage from '@/pages/ItemsContentPage.vue'
import DisplayItemsPage from '@/pages/DisplayItemsPage.vue'
import DailyArchivesPage from '@/pages/DailyArchivesPage.vue'
import FeedPostsPage from '@/pages/FeedPostsPage.vue'
import QaPage from '@/pages/QaPage.vue'
import ScrapersPage from '@/pages/ScrapersPage.vue'
import PromptsPage from '@/pages/PromptsPage.vue'
import RankingPage from '@/pages/RankingPage.vue'
import SystemSettingsPage from '@/pages/SystemSettingsPage.vue'
import PipelineRunsPage from '@/pages/PipelineRunsPage.vue'
import AnalyticsPage from '@/pages/AnalyticsPage.vue'

const { authLoading, isLoggedIn, handleAuthSession, setupAuthListener, reinit } = useSupabase()
const { settings, loadSettings, saveSettings } = useSettings()
const { showToast } = useToast()

const route = readAdminRoute(location.search)
const currentTab = ref(route.tab)
const dailyBreakPage = ref<InstanceType<typeof DailyBreakPage>>()
const showSettings = ref(false)
const octopusLogFocusDate = ref(route.tab === 'octp-logs' ? route.date : '')
const octopusLogFocusRunId = ref(route.run)
const displayFocusDate = ref(route.tab === 'display' ? route.date : '')

const opsCenterPage = ref<InstanceType<typeof OpsCenterPage>>()
const octopusConfigsPage = ref<InstanceType<typeof OctopusConfigsPage>>()
const octopusObservationsPage = ref<InstanceType<typeof OctopusObservationsPage>>()
const octopusLogsPage = ref<InstanceType<typeof OctopusLogsPage>>()
const octopusPipelinesPage = ref<InstanceType<typeof OctopusPipelinesPage>>()
const rawPage = ref<InstanceType<typeof RawItemsPage>>()
const processedPage = ref<InstanceType<typeof ProcessedItemsPage>>()
const contentPage = ref<InstanceType<typeof ItemsContentPage>>()
const displayPage = ref<InstanceType<typeof DisplayItemsPage>>()
const archivesPage = ref<InstanceType<typeof DailyArchivesPage>>()
const feedPostsPage = ref<InstanceType<typeof FeedPostsPage>>()
const qaPage = ref<InstanceType<typeof QaPage>>()
const scrapersPage = ref<InstanceType<typeof ScrapersPage>>()
const promptsPage = ref<InstanceType<typeof PromptsPage>>()
const rankingPage = ref<InstanceType<typeof RankingPage>>()
const systemSettingsPage = ref<InstanceType<typeof SystemSettingsPage>>()
const pipelineRunsPage = ref<InstanceType<typeof PipelineRunsPage>>()
const analyticsPage = ref<InstanceType<typeof AnalyticsPage>>()

function reloadCurrentTab() {
  const loaders: Record<string, () => void> = {
    'daily-break': () => dailyBreakPage.value?.loadItems(),
    'ops-center': () => opsCenterPage.value?.loadItems(),
    'octp-configs': () => octopusConfigsPage.value?.loadItems(),
    'octp-observations': () => octopusObservationsPage.value?.loadItems(),
    'octp-logs': () => octopusLogsPage.value?.loadItems(),
    'octp-pipelines': () => octopusPipelinesPage.value?.loadItems(),
    raw: () => rawPage.value?.loadItems(),
    processed: () => processedPage.value?.loadItems(),
    content: () => contentPage.value?.loadItems(),
    display: () => displayPage.value?.loadItems(),
    archives: () => archivesPage.value?.loadItems(),
    'feed-posts': () => feedPostsPage.value?.loadItems(),
    qa: () => qaPage.value?.loadItems(),
    scrapers: () => scrapersPage.value?.loadItems(),
    prompts: () => promptsPage.value?.loadItems(),
    ranking: () => rankingPage.value?.loadItems(),
    cfgsettings: () => systemSettingsPage.value?.loadItems(),
    runs: () => pipelineRunsPage.value?.loadItems(),
    analytics: () => analyticsPage.value?.loadItems(),
  }
  loaders[currentTab.value]?.()
}

function restoreRoute() {
  const route = readAdminRoute(location.search)
  currentTab.value = route.tab
  octopusLogFocusDate.value = route.tab === 'octp-logs' ? route.date : ''
  octopusLogFocusRunId.value = route.run
  displayFocusDate.value = route.tab === 'display' ? route.date : ''
}

function navigateToTab(tab: string, date = '', run = '') {
  const href = adminHref({ tab, date, run })
  if (location.pathname + location.search !== href) history.pushState(null, '', href)
  restoreRoute()
}

function openOctopusRunLogs(payload: { date?: string; runId?: string }) {
  navigateToTab('octp-logs', payload.date, payload.runId)
}

function openDisplayForDate(date: string) {
  navigateToTab('display', date)
}

function handleEnvChange() {
  reloadCurrentTab()
}

function handleSaveSettings() {
  saveSettings()
  showSettings.value = false
  reloadCurrentTab()
}

const octopusConfigCount = ref(0)
const subscribedSourceCount = ref(0)

onMounted(async () => {
  window.addEventListener('popstate', restoreRoute)
  await handleAuthSession()
  const saved = sessionStorage.getItem('aha-admin-return')
  if (isLoggedIn.value && saved) {
    sessionStorage.removeItem('aha-admin-return')
    history.replaceState(null, '', adminHref(readAdminRoute(saved)))
    restoreRoute()
  }
  loadSettings()

  setupAuthListener(() => {
    reloadCurrentTab()
  })

  if (isLoggedIn.value) {
    reloadCurrentTab()
  }
})
onUnmounted(() => window.removeEventListener('popstate', restoreRoute))
</script>

<template>
  <!-- Auth Loading -->
  <div v-if="authLoading" class="login-loading">
    <svg class="animate-spin h-5 w-5 text-accent" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
      <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
      <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
    </svg>
    验证登录状态...
  </div>

  <!-- Login Screen -->
  <LoginScreen v-else-if="!isLoggedIn" />

  <!-- Main App -->
  <div v-else class="flex h-screen w-full overflow-hidden" style="background: var(--bg); color: var(--text); font-family: var(--sans);">
    <AppSidebar
      :current-tab="currentTab" @update:current-tab="navigateToTab"
      :octopus-config-count="octopusConfigCount"
      :raw-count="0"
      :processed-count="0"
      :display-count="0"
      :scraper-count="subscribedSourceCount"
      :prompt-count="0"
      @env-change="handleEnvChange"
      @open-settings="showSettings = true"
    />

    <div class="main">
      <DailyBreakPage v-if="currentTab === 'daily-break'" ref="dailyBreakPage" @configure="navigateToTab('octp-configs')" />
      <OpsCenterPage v-if="currentTab === 'ops-center'" ref="opsCenterPage" @navigate="navigateToTab" />
      <OctopusConfigsPage v-if="currentTab === 'octp-configs'" ref="octopusConfigsPage" @count="octopusConfigCount = $event" />
      <OctopusObservationsPage v-if="currentTab === 'octp-observations'" ref="octopusObservationsPage" />
      <OctopusLogsPage v-if="currentTab === 'octp-logs'" ref="octopusLogsPage" :focus-date="octopusLogFocusDate" :focus-run-id="octopusLogFocusRunId" />
      <OctopusPipelinesPage v-if="currentTab === 'octp-pipelines'" ref="octopusPipelinesPage" @navigate="navigateToTab" />
      <RawItemsPage v-if="currentTab === 'raw'" ref="rawPage" />
      <ProcessedItemsPage v-if="currentTab === 'processed'" ref="processedPage" />
      <ItemsContentPage v-if="currentTab === 'content'" ref="contentPage" />
      <DisplayItemsPage v-if="currentTab === 'display'" ref="displayPage" :focus-date="displayFocusDate" />
      <DailyArchivesPage v-if="currentTab === 'archives'" ref="archivesPage" @open-display-date="openDisplayForDate" />
      <FeedPostsPage v-if="currentTab === 'feed-posts'" ref="feedPostsPage" />
      <QaPage v-if="currentTab === 'qa'" ref="qaPage" />
      <ScrapersPage v-if="currentTab === 'scrapers'" ref="scrapersPage" @count="subscribedSourceCount = $event" @navigate="navigateToTab" />
      <PromptsPage v-if="currentTab === 'prompts'" ref="promptsPage" />
      <RankingPage v-if="currentTab === 'ranking'" ref="rankingPage" />
      <SystemSettingsPage v-if="currentTab === 'cfgsettings'" ref="systemSettingsPage" @navigate="navigateToTab" />
      <PipelineRunsPage v-if="currentTab === 'runs'" ref="pipelineRunsPage" @open-octopus-logs="openOctopusRunLogs" />
      <AnalyticsPage v-if="currentTab === 'analytics'" ref="analyticsPage" />
    </div>

    <SettingsModal :show="showSettings" @close="showSettings = false" @save="handleSaveSettings" />
  </div>

  <AppToast />
</template>
