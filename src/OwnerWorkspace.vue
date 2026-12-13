<script setup lang="ts">
import { ref } from 'vue'
import type { OwnerTab } from './navigation/workspace'

import OpsCenterPage from '@/pages/OpsCenterPage.vue'
import OctopusSourcesPage from '@/pages/OctopusSourcesPage.vue'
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
import DailyReviewPage from '@/pages/DailyReviewPage.vue'
import AnalyticsPage from '@/pages/AnalyticsPage.vue'

const props = defineProps<{ logDate?: string }>()
const currentTab = defineModel<OwnerTab>('tab', { required: true })
const emit = defineEmits<{ count: [tab: OwnerTab, count: number]; published: [] }>()
const octopusLogFocusDate = ref(props.logDate || '')
const octopusLogFocusRunId = ref('')
const displayFocusDate = ref('')

function navigateToTab(tab: OwnerTab) {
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

</script>

<template>
  <div class="owner-workspace">
    <div class="main">
      <OpsCenterPage v-if="currentTab === 'site-release'" release-only @navigate="navigateToTab" />
      <OpsCenterPage v-if="currentTab === 'ops-center'" @navigate="navigateToTab" />
      <OctopusSourcesPage v-if="currentTab === 'octp-sources'" />
      <OctopusConfigsPage v-if="currentTab === 'octp-configs'" @count="emit('count', 'octp-configs', $event)" />
      <OctopusObservationsPage v-if="currentTab === 'octp-observations'" />
      <OctopusLogsPage v-if="currentTab === 'octp-logs'" :focus-date="octopusLogFocusDate" :focus-run-id="octopusLogFocusRunId" />
      <OctopusPipelinesPage v-if="currentTab === 'octp-pipelines'" @navigate="navigateToTab" />
      <RawItemsPage v-if="currentTab === 'raw'" />
      <ProcessedItemsPage v-if="currentTab === 'processed'" />
      <ItemsContentPage v-if="currentTab === 'content'" />
      <DisplayItemsPage v-if="currentTab === 'display'" :focus-date="displayFocusDate" />
      <DailyArchivesPage v-if="currentTab === 'archives'" @open-display-date="openDisplayForDate" @published="emit('published')" />
      <FeedPostsPage v-if="currentTab === 'feed-posts'" />
      <QaPage v-if="currentTab === 'qa'" />
      <ScrapersPage v-if="currentTab === 'scrapers'" @count="emit('count', 'scrapers', $event)" @navigate="navigateToTab" />
      <PromptsPage v-if="currentTab === 'prompts'" />
      <RankingPage v-if="currentTab === 'ranking'" />
      <SystemSettingsPage v-if="currentTab === 'cfgsettings'" @navigate="navigateToTab" />
      <PipelineRunsPage v-if="currentTab === 'runs'" @open-octopus-logs="openOctopusRunLogs" />
      <DailyReviewPage v-if="currentTab === 'daily-review'" />
      <AnalyticsPage v-if="currentTab === 'analytics'" />
    </div>

  </div>
</template>
