<script setup lang="ts">
import { ref } from 'vue'
import { useSettings } from '@/composables/useSettings'

import AppSidebar from '@/components/AppSidebar.vue'
import AppToast from '@/components/AppToast.vue'
import SettingsModal from '@/components/SettingsModal.vue'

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

const props = defineProps<{ initialTab: string }>()
defineEmits<{ overview: [] }>()
const { loadSettings, saveSettings } = useSettings()
const currentTab = ref(props.initialTab)
const showSettings = ref(false)
const octopusLogFocusDate = ref('')
const octopusLogFocusRunId = ref('')
const displayFocusDate = ref('')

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

function navigateToTab(tab: string) {
  currentTab.value = tab
}

function openOctopusRunLogs(payload: { date?: string; runId?: string }) {
  octopusLogFocusDate.value = payload.date || ''
  octopusLogFocusRunId.value = payload.runId || ''
  currentTab.value = 'octp-logs'
}

function openDisplayForDate(date: string) {
  displayFocusDate.value = date
  currentTab.value = 'display'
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

// Restore the selected environment before any child starts reading its tables.
loadSettings()
</script>

<template>
  <div class="owner-workspace flex h-screen w-full overflow-hidden">
    <AppSidebar
      v-model:current-tab="currentTab"
      :octopus-config-count="octopusConfigCount"
      :raw-count="0"
      :processed-count="0"
      :display-count="0"
      :scraper-count="subscribedSourceCount"
      :prompt-count="0"
      @overview="$emit('overview')"
      @env-change="handleEnvChange"
      @open-settings="showSettings = true"
    />

    <div class="main">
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
