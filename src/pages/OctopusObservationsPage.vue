<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useSupabase } from '@/composables/useSupabase'
import { useToast } from '@/composables/useToast'
import { listOctopusObservations } from '@/composables/useOctopus'
import type { JsonValue, RawItemSnapshotRow } from '@/types/octopus'
import EmptyState from '@/components/EmptyState.vue'

const ALL_TYPES = '__all__'

const { supabase } = useSupabase()
const { showToast } = useToast()

const rows = shallowRef<RawItemSnapshotRow[]>([])
const selectedRow = shallowRef<RawItemSnapshotRow | null>(null)
const selectedItemType = ref(ALL_TYPES)
const source = ref('')
const query = ref('')
const requestedDate = ref('')
const displayDate = ref('')
const loading = ref(false)
const error = ref('')

let currentController: AbortController | null = null

const sources = computed(() => [...new Set(rows.value.map((r) => r.sub_source_type))].sort())
const sourceRows = computed(() => rows.value.filter((r) => !source.value || r.sub_source_type === source.value))

const itemTypeSummaries = computed(() => {
  const map = new Map<string, number>()
  for (const r of sourceRows.value) {
    const key = r.item_type || 'unknown'
    map.set(key, (map.get(key) || 0) + 1)
  }
  return Array.from(map.entries())
    .map(([itemType, count]) => ({ itemType, count }))
    .sort((a, b) => b.count - a.count || a.itemType.localeCompare(b.itemType))
})

const visibleRows = computed(() => {
  const q = query.value.trim().toLowerCase()
  return sourceRows.value
    .filter((r) => selectedItemType.value === ALL_TYPES || r.item_type === selectedItemType.value)
    .filter((r) => {
      if (!q) return true
      const hay = [r.id, r.title, r.url, r.author_id, r.source_type, r.sub_source_type, r.item_type, r.content]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
    .sort((a, b) => {
      const sc = a.sub_source_type.localeCompare(b.sub_source_type)
      if (sc !== 0) return sc
      return (b.updated_date || '').localeCompare(a.updated_date || '')
    })
})

function formatTime(value?: string | null) {
  if (!value) return '-'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '-'
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d)
}

function previewText(value?: string | null, maxLen = 140) {
  const text = (value || '').replace(/\s+/g, ' ').trim()
  if (!text) return '无正文内容'
  return text.length <= maxLen ? text : `${text.slice(0, maxLen)}...`
}

function formatJson(value: JsonValue | null | undefined) {
  if (value === undefined || value === null) return '-'
  return JSON.stringify(value, null, 2)
}

async function loadItems() {
  if (currentController) currentController.abort()
  const controller = new AbortController()
  currentController = controller

  loading.value = true
  error.value = ''
  selectedRow.value = null
  try {
    const result = await listOctopusObservations(supabase.value, requestedDate.value, controller.signal)
    if (controller.signal.aborted) return
    rows.value = result.rows
    displayDate.value = result.date
    if (source.value && !result.rows.some((r) => r.sub_source_type === source.value)) {
      source.value = ''
    }
    if (selectedItemType.value !== ALL_TYPES && !result.rows.some((r) => r.item_type === selectedItemType.value)) {
      selectedItemType.value = ALL_TYPES
    }
    if (visibleRows.value.length > 0) {
      selectedRow.value = visibleRows.value[0]
    }
  } catch (e: any) {
    if (controller.signal.aborted) return
    error.value = e?.message || String(e)
    showToast(error.value)
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

function handleDateChange(e: Event) {
  requestedDate.value = (e.target as HTMLInputElement).value
  void loadItems()
}

onBeforeUnmount(() => {
  if (currentController) currentController.abort()
})

defineExpose({ loadItems })
onMounted(loadItems)
</script>

<template>
  <div class="page active">
    <div class="two-pane">
      <!-- Left: observation list + filters -->
      <div class="list-pane" style="width:420px; min-width:420px;">
        <div class="list-pane-header">
          <div>
            <div class="list-pane-title">原始采集观测</div>
            <div class="text-[11px] font-mono text-text-dim mt-0.5">
              {{ displayDate || '-' }} · 共 {{ visibleRows.length }}/{{ rows.length }} 条
            </div>
          </div>
          <button class="btn-secondary" style="padding:5px 10px; font-size:12px;" :disabled="loading" @click="loadItems">
            {{ loading ? '加载中...' : '刷新' }}
          </button>
        </div>

        <div class="px-3 py-2.5 border-b border-border flex flex-col gap-2">
          <div class="flex gap-2">
            <input
              type="date"
              class="form-input text-xs font-mono"
              style="padding:6px 8px; flex:1;"
              :value="requestedDate || displayDate"
              @change="handleDateChange"
            >
            <select
              v-model="source"
              class="form-select text-xs"
              style="padding:6px 8px; flex:1;"
              @change="selectedItemType = ALL_TYPES"
            >
              <option value="">全部来源 ({{ sources.length }})</option>
              <option v-for="s in sources" :key="s" :value="s">{{ s }}</option>
            </select>
          </div>

          <input
            v-model="query"
            type="text"
            class="form-input text-xs"
            style="padding:6px 10px;"
            placeholder="搜索 ID、标题、URL、作者或正文..."
          >

          <div class="flex flex-wrap gap-1">
            <button
              type="button"
              class="text-[11px] font-mono px-2 py-0.5 rounded-md cursor-pointer transition-colors"
              :style="selectedItemType === ALL_TYPES ? 'background:var(--accent-glow); color:var(--accent-bright);' : 'background:var(--surface2); color:var(--text-muted);'"
              @click="selectedItemType = ALL_TYPES"
            >
              全部 {{ sourceRows.length }}
            </button>
            <button
              v-for="s in itemTypeSummaries"
              :key="s.itemType"
              type="button"
              class="text-[11px] font-mono px-2 py-0.5 rounded-md cursor-pointer transition-colors"
              :style="selectedItemType === s.itemType ? 'background:var(--accent-glow); color:var(--accent-bright);' : 'background:var(--surface2); color:var(--text-muted);'"
              @click="selectedItemType = s.itemType"
            >
              {{ s.itemType }} {{ s.count }}
            </button>
          </div>
        </div>

        <div class="item-list">
          <div v-if="error" class="p-4 text-xs text-red">{{ error }}</div>
          <div v-else-if="loading" class="p-10 text-center text-xs text-text-muted">加载采集记录中...</div>
          <div v-else-if="visibleRows.length === 0" class="p-10 text-center text-xs text-text-dim">
            {{ rows.length === 0 ? '当天没有采集记录' : '没有匹配的采集记录' }}
          </div>
          <div
            v-for="row in visibleRows"
            :key="`${row.snapshot_date}:${row.sub_source_type}:${row.id}`"
            :class="['content-card', selectedRow?.id === row.id && selectedRow?.sub_source_type === row.sub_source_type ? 'active' : '']"
            @click="selectedRow = row"
          >
            <div class="card-top">
              <div class="card-title">{{ row.title }}</div>
              <span class="card-tag font-mono">{{ row.item_type || 'unknown' }}</span>
            </div>
            <div class="card-preview">{{ previewText(row.content) }}</div>
            <div class="card-meta">
              <div class="meta-pill">{{ row.sub_source_type }}</div>
              <div class="meta-pill">{{ formatTime(row.updated_date) }}</div>
              <div v-if="row.author_id" class="meta-pill">{{ row.author_id }}</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Right: observation detail -->
      <div class="detail-pane" v-if="selectedRow">
        <div class="detail-topbar">
          <div class="mini-stat">类型 <span class="mini-stat-val font-mono">{{ selectedRow.item_type }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">渠道 <span class="mini-stat-val font-mono">{{ selectedRow.sub_source_type }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">日期 <span class="mini-stat-val font-mono">{{ selectedRow.snapshot_date }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">更新 <span class="mini-stat-val font-mono">{{ formatTime(selectedRow.updated_date) }}</span></div>
        </div>

        <div class="detail-header">
          <div class="min-w-0">
            <div class="detail-title-row">
              <div class="detail-title">{{ selectedRow.title }}</div>
            </div>
            <div class="flex items-center gap-3 mt-1.5 text-xs font-mono text-text-dim flex-wrap">
              <span>ID: {{ selectedRow.id }}</span>
              <span v-if="selectedRow.source_published_date">源发布: {{ formatTime(selectedRow.source_published_date) }}</span>
              <span v-if="selectedRow.source_type">来源 {{selectedRow.source_type}} / {{selectedRow.sub_source_type}}</span>
              <span v-if="selectedRow.created_date">采集 {{formatTime(selectedRow.created_date)}}</span>
              <a v-if="selectedRow.author_url && /^https?:\/\//i.test(selectedRow.author_url)" :href="selectedRow.author_url" target="_blank" rel="noreferrer">{{selectedRow.author_id || '作者主页'}} ↗</a>
              <span v-else-if="selectedRow.author_id">作者 {{ selectedRow.author_id }}</span>
            </div>
          </div>
          <div class="detail-actions">
            <a
              v-if="selectedRow.url"
              :href="selectedRow.url"
              target="_blank"
              rel="noopener noreferrer"
              class="btn-secondary"
              style="text-decoration:none; display:inline-flex; align-items:center; gap:6px;"
            >
              打开原文 ↗
            </a>
          </div>
        </div>

        <div class="detail-body">
          <div class="content-block">
            <div class="block-label">正文 (content)</div>
            <div class="block-text whitespace-pre-wrap text-sm" style="max-height:360px; overflow-y:auto;">
              {{ selectedRow.content || '无正文内容' }}
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div class="content-block" style="margin-bottom:0">
              <div class="block-label">metrics</div>
              <pre class="font-mono text-[11px] text-text-muted bg-bg p-3 rounded-lg border border-border overflow-auto max-h-[260px]">{{ formatJson(selectedRow.metrics) }}</pre>
            </div>
            <div class="content-block" style="margin-bottom:0">
              <div class="block-label">context_content</div>
              <pre class="font-mono text-[11px] text-text-muted bg-bg p-3 rounded-lg border border-border overflow-auto max-h-[260px]">{{ formatJson(selectedRow.context_content) }}</pre>
            </div>
            <div class="content-block" style="margin-bottom:0">
              <div class="block-label">extra</div>
              <pre class="font-mono text-[11px] text-text-muted bg-bg p-3 rounded-lg border border-border overflow-auto max-h-[260px]">{{ formatJson(selectedRow.extra) }}</pre>
            </div>
            <div class="content-block" style="margin-bottom:0">
              <div class="block-label">scrape_config_snapshot</div>
              <pre class="font-mono text-[11px] text-text-muted bg-bg p-3 rounded-lg border border-border overflow-auto max-h-[260px]">{{ formatJson(selectedRow.scrape_config_snapshot) }}</pre>
            </div>
          </div>
        </div>
      </div>

      <EmptyState v-else title="选择一条采集观测记录" subtitle="从左侧按日期与来源筛选并查看原始素材详情" />
    </div>
  </div>
</template>
