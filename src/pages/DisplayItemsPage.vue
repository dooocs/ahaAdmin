<script setup lang="ts">
import { ref, shallowRef, watch, onMounted } from 'vue'
import { useSupabase } from '@/composables/useSupabase'
import { useSettings } from '@/composables/useSettings'
import { useToast } from '@/composables/useToast'
import { useSourceFilter } from '@/composables/useSourceFilter'
import DateNavigator from '@/components/DateNavigator.vue'
import SourceFilter from '@/components/SourceFilter.vue'
import EmptyState from '@/components/EmptyState.vue'
import ItemEnrichmentPanel, { type EnrichmentRow } from '@/components/ItemEnrichmentPanel.vue'

const props = defineProps<{ focusDate?: string }>()

const { supabase } = useSupabase()
const { settings } = useSettings()
const { showToast } = useToast()

const items = ref<any[]>([])
const selectedItem = ref<any>(null)
const selectedEnrichments = shallowRef<EnrichmentRow[]>([])
const loadingEnrichments = ref(false)
const archiveError = ref(false)
let latestRequest = 0
const archiveRecord = ref<any>(null)
const loading = ref(false)
const date = ref(props.focusDate || '')

const { activeSources, dynamicSourceOptions, filteredItems, toggleSource, toggleAllSources, syncSources } = useSourceFilter(items)

watch(
  () => props.focusDate,
  (nextDate) => {
    if (nextDate && nextDate !== date.value) {
      date.value = nextDate
      void loadItems()
    }
  },
)

watch(selectedItem, async (newVal) => {
  if (!newVal) {
    selectedEnrichments.value = []
    return
  }
  loadingEnrichments.value = true
  try {
    const { data, error } = await supabase.value
      .from(`item_enrichments${settings.tableSuffix}`)
      .select('enrichment_type, enricher_name, data')
      .eq('item_id', newVal.processed_item_id)
      .eq('snapshot_date', newVal.snapshot_date)
    selectedEnrichments.value = error ? [] : ((data || []) as EnrichmentRow[])
  } catch {
    selectedEnrichments.value = []
  } finally {
    loadingEnrichments.value = false
  }
})

async function loadItems() {
  const request = ++latestRequest
  loading.value = true
  archiveRecord.value = null
  archiveError.value = false
  try {
    if (!date.value) {
      const { data: latest } = await supabase.value
        .from(`display_items${settings.tableSuffix}`)
        .select('snapshot_date').order('snapshot_date', { ascending: false }).limit(1)
      if (request !== latestRequest) return
      if (latest?.length) date.value = latest[0].snapshot_date
    }
    let query = supabase.value
      .from(`display_items${settings.tableSuffix}`)
      .select('*').order('rank', { ascending: true })
    if (date.value) query = query.eq('snapshot_date', date.value)
    const { data, error } = await query
    if (request !== latestRequest) return
    if (error) throw error

    if (date.value && !settings.isTest) {
      const { data: arch, error: readError } = await supabase.value
        .from('daily_archives')
        .select('snapshot_date, item_count, aha_score, aha_delta, percentile_tier')
        .eq('snapshot_date', date.value)
        .maybeSingle()
      if (request !== latestRequest) return
      archiveError.value = Boolean(readError)
      archiveRecord.value = arch || null
    }

    if (data && data.length > 0) {
      const itemIds = data.map((item: any) => item.processed_item_id)
      const { data: eventData, error: eventError } = await supabase.value
        .from(`user_events${settings.tableSuffix}`)
        .select('item_id, event_type')
        .in('item_id', itemIds)
        .eq('snapshot_date', date.value)
      if (!eventError && eventData) {
        const counts: Record<string, any> = {}
        eventData.forEach((event: any) => {
          if (!counts[event.item_id]) counts[event.item_id] = { impression: 0, click: 0, click_original: 0 }
          counts[event.item_id][event.event_type]++
        })
        data.forEach((item: any) => {
          const c = counts[item.processed_item_id] || { impression: 0, click: 0, click_original: 0 }
          item.impressions = c.impression; item.clicks = c.click; item.clicks_original = c.click_original
        })
      }
    }

    if (request !== latestRequest) return
    items.value = data || []
    selectedItem.value = items.value.length > 0 ? items.value[0] : null
    syncSources()
  } catch (e: any) {
    if (request !== latestRequest) return
    archiveError.value = true
    items.value = []
    selectedItem.value = null
    showToast(e.message)
  } finally {
    if (request === latestRequest) loading.value = false
  }
}

defineExpose({ loadItems })
onMounted(loadItems)
</script>

<template>
  <div class="page active">
    <div class="two-pane">
      <div class="list-pane">
        <div class="list-search">
          <DateNavigator v-model="date" @change="loadItems" />
        </div>
        <div v-if="date && !settings.isTest" class="px-3 py-2 border-b border-border flex items-center justify-between text-[11px] font-mono">
          <span v-if="archiveRecord" class="flex items-center gap-1.5">
            <span
              :class="['card-tag', archiveRecord.item_count === items.length ? 'tag-done' : 'tag-pending']"
            >
              {{ archiveRecord.item_count === items.length ? '已归档校验' : `归档差异 (${archiveRecord.item_count}/${items.length})` }}
            </span>
          </span>
          <span v-else class="text-text-dim">{{ loading ? '正在核验归档…' : archiveError ? '归档暂时无法核验' : '未找到当日归档' }}</span>
          <span v-if="archiveRecord?.aha_score != null" class="text-text-muted">AHA {{ archiveRecord.aha_score }}</span>
        </div>
        <div class="item-list">
          <div
            v-for="item in filteredItems"
            :key="item.id"
            :class="['content-card', selectedItem?.id === item.id ? 'active' : '']"
            @click="selectedItem = item"
          >
            <div class="card-top">
              <div class="card-title">{{ item.processed_title }}</div>
              <span class="card-tag tag-done">Rank {{ item.rank }}</span>
            </div>
            <div class="card-preview">{{ item.summary }}</div>
            <div class="card-meta">
              <div class="meta-pill"><div class="dot-live"></div><span class="live-label">{{ settings.isTest ? '测试' : '线上' }}</span></div>
              <div class="meta-pill">AHA {{ item.aha_index }}</div>
              <div class="meta-pill" title="曝光">👁 {{ item.impressions ?? '—' }}</div>
              <div class="meta-pill" title="点击">🖱 {{ item.clicks ?? '—' }}</div>
            </div>
          </div>
          <div v-if="filteredItems.length === 0 && !loading" class="p-10 text-center text-text-dim text-xs">暂无匹配内容</div>
        </div>
        <SourceFilter :sources="dynamicSourceOptions" :active-sources="activeSources" @toggle="toggleSource" @toggle-all="toggleAllSources" />
      </div>

      <div class="detail-pane" v-if="selectedItem">
        <div class="detail-topbar">
          <div class="mini-stat">Rank <span class="mini-stat-val">{{ selectedItem.rank }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">AHA <span class="mini-stat-val" style="color:var(--green)">{{ selectedItem.aha_index }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">来源 <span class="mini-stat-val">{{ selectedItem.source_name || '-' }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">日期 <span class="mini-stat-val">{{ selectedItem.snapshot_date }}</span></div>
        </div>
        <div class="detail-header">
          <div class="detail-title-row">
            <div class="detail-title">{{ selectedItem.processed_title }}</div>
            <span class="card-tag tag-done">展示中</span>
          </div>
          <div class="detail-actions">
            <a
              v-if="selectedItem.original_url"
              :href="selectedItem.original_url"
              target="_blank"
              rel="noopener noreferrer"
              class="btn-primary"
              style="text-decoration:none; display:inline-flex; align-items:center; gap:6px;"
            >
              查看原文 ↗
            </a>
          </div>
        </div>
        <div class="detail-body">
          <div class="content-block">
            <div class="block-label">实时数据</div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px;">
              <div class="qa-score-card">
                <div class="score-label">曝光 (Impression)</div>
                <div class="score-val" style="color:var(--text)">{{ selectedItem.impressions ?? '—' }}</div>
              </div>
              <div class="qa-score-card">
                <div class="score-label">点击 (Click)</div>
                <div class="score-val" style="color:var(--text)">{{ selectedItem.clicks ?? '—' }}</div>
              </div>
              <div class="qa-score-card">
                <div class="score-label">点击原文 (Original)</div>
                <div class="score-val" style="color:var(--text)">{{ selectedItem.clicks_original ?? '—' }}</div>
              </div>
            </div>
          </div>
          <ItemEnrichmentPanel
            :rows="selectedEnrichments"
            :fallback-enrichment="selectedItem.extra?.enrichment"
            :loading="loadingEnrichments"
          />
          <div class="content-block">
            <div class="block-label">专家洞察</div>
            <div class="block-text italic text-text-dim">"{{ selectedItem.expert_insight || '暂无专家洞察' }}"</div>
          </div>
          <div class="content-block">
            <div class="block-label">摘要</div>
            <div class="block-text">{{ selectedItem.summary }}</div>
          </div>
          <div class="content-block">
            <div class="block-label">标签 & 关键词</div>
            <div class="flex flex-wrap gap-2">
              <span v-for="tag in selectedItem.tags" :key="tag" class="version-tag">{{ tag }}</span>
              <span v-for="kw in selectedItem.keywords" :key="kw" class="version-tag" style="border-color:var(--accent-dim)">{{ kw }}</span>
            </div>
          </div>
        </div>
      </div>
      <EmptyState v-else title="选择一条展示内容" subtitle="从左侧列表选择一条内容查看详情">
        <template #icon>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
        </template>
      </EmptyState>
    </div>
  </div>
</template>
