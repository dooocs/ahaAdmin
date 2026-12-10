<script setup lang="ts">
import ReadNotice from "@/components/ReadNotice.vue"
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { useSupabase } from '@/composables/useSupabase'
import { useToast } from '@/composables/useToast'
import {
  listOctopusLogDateSummaries,
  listOctopusLogsByDate,
  listOctopusScraperConfigs,
} from '@/composables/useOctopus'
import type {
  JsonValue,
  ScraperConfigRow,
  ScraperLogDateSummaryRow,
  ScraperLogRow,
  ScraperLogStatus,
} from '@/types/octopus'

const props = defineProps<{
  focusDate?: string
  focusRunId?: string
}>()

const { supabase } = useSupabase()
const { showToast } = useToast()

type DateSummary = {
  date: string
  total: number
  success: number
  failed: number
  running: number
  partial: number
  skipped: number
  latestCreated: string
}

const statusLabels: Record<ScraperLogStatus, string> = {
  running: '运行中',
  success: '成功',
  failed: '失败',
  partial: '部分成功',
  skipped: '跳过',
}

const configs = shallowRef<ScraperConfigRow[]>([])
const dateRows = shallowRef<ScraperLogDateSummaryRow[]>([])
const selectedDate = ref('')
const logs = shallowRef<ScraperLogRow[]>([])
const statusFilter = ref<'all' | ScraperLogStatus>('all')
const runIdFilter = ref('')
const search = ref('')
const loadingDates = ref(false)
const loadingLogs = ref(false)
const error = ref('')
let activeRequest = 0

const configsById = computed(() => {
  const map = new Map<string, ScraperConfigRow>()
  for (const c of configs.value) map.set(c.id, c)
  return map
})

const dateSummaries = computed<DateSummary[]>(() => {
  const map = new Map<string, DateSummary>()
  for (const row of dateRows.value) {
    if (!row.snapshot_date) continue
    const cur = map.get(row.snapshot_date) || {
      date: row.snapshot_date,
      total: 0,
      success: 0,
      failed: 0,
      running: 0,
      partial: 0,
      skipped: 0,
      latestCreated: '',
    }
    cur.total += 1
    if (cur[row.status] !== undefined) cur[row.status] += 1
    if (row.created_date && (!cur.latestCreated || row.created_date > cur.latestCreated)) {
      cur.latestCreated = row.created_date
    }
    map.set(row.snapshot_date, cur)
  }
  return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date))
})

const selectedSummary = computed(() => dateSummaries.value.find((s) => s.date === selectedDate.value))

function readText(record: Record<string, JsonValue> | undefined, key: string) {
  const value = record?.[key]
  return typeof value === 'string' ? value : ''
}

function readNumber(record: Record<string, JsonValue> | undefined, key: string) {
  const value = record?.[key]
  return typeof value === 'number' ? value : null
}

function logTitle(row: ScraperLogRow) {
  const cfg = row.scraper_config_id ? configsById.value.get(row.scraper_config_id) : undefined
  return readText(row.config_snapshot, 'name') || cfg?.name || '未命名抓取器'
}

function logScraper(row: ScraperLogRow) {
  const cfg = row.scraper_config_id ? configsById.value.get(row.scraper_config_id) : undefined
  return row.scraper || readText(row.config_snapshot, 'scraper') || cfg?.scraper || 'unknown'
}

const filteredLogs = computed(() => {
  const q = search.value.trim().toLowerCase()
  const rid = runIdFilter.value.trim()
  return logs.value.filter((row) => {
    if (statusFilter.value !== 'all' && row.status !== statusFilter.value) return false
    if (rid && row.run_id !== rid) return false
    if (!q) return true
    return [logTitle(row), logScraper(row), row.sub_source_type, row.error_message, row.run_id]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(q)
  })
})

function summarizeDate(summary: DateSummary) {
  const parts: string[] = []
  if (summary.success) parts.push(`${summary.success} 成功`)
  if (summary.failed) parts.push(`${summary.failed} 失败`)
  if (summary.running) parts.push(`${summary.running} 运行中`)
  if (summary.partial) parts.push(`${summary.partial} 部分`)
  if (summary.skipped) parts.push(`${summary.skipped} 跳过`)
  return parts.join(' · ') || `${summary.total} 次`
}

function formatTime(value?: string | null) {
  if (!value) return '-'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '-'
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d)
}

function formatDuration(durationMs?: number | null) {
  if (durationMs === undefined || durationMs === null) return '-'
  if (durationMs < 1000) return `${durationMs} ms`
  if (durationMs < 60_000) return `${(durationMs / 1000).toFixed(1)} s`
  return `${Math.round(durationMs / 60_000)} min`
}

function statusTagClass(status: ScraperLogStatus) {
  if (status === 'success') return 'tag-done'
  if (status === 'failed') return 'tag-fail'
  if (status === 'partial' || status === 'skipped') return 'tag-pending'
  return 'tag-processing'
}

async function loadLogsForDate(date: string) {
  const request = ++activeRequest
  logs.value = []
  if (!date) {
    loadingLogs.value = false
    return
  }
  loadingLogs.value = true
  error.value = ''
  try {
    const rows = await listOctopusLogsByDate(supabase.value, date)
    if (request === activeRequest) logs.value = rows
  } catch (e: any) {
    if (request !== activeRequest) return
    logs.value = []
    error.value = e?.message || String(e)
  } finally {
    if (request === activeRequest) loadingLogs.value = false
  }
}

async function loadItems() {
  loadingDates.value = true
  error.value = ''
  try {
    const [cfgRows, summaries] = await Promise.all([
      listOctopusScraperConfigs(supabase.value).catch(() => []),
      listOctopusLogDateSummaries(supabase.value),
    ])
    configs.value = cfgRows
    dateRows.value = summaries
    const dates = dateSummaries.value
    if (props.focusDate && !selectedDate.value) {
      selectedDate.value = props.focusDate
    } else if (!selectedDate.value || !dates.some((d) => d.date === selectedDate.value)) {
      selectedDate.value = dates[0]?.date || ''
    }
    if (props.focusRunId) {
      runIdFilter.value = props.focusRunId
    }
    await loadLogsForDate(selectedDate.value)
  } catch (e: any) {
    error.value = e?.message || String(e)
    showToast(error.value)
  } finally {
    loadingDates.value = false
  }
}

watch(
  () => [props.focusDate, props.focusRunId],
  ([d, rid]) => {
    if (rid !== undefined) runIdFilter.value = rid || ''
    if (d && d !== selectedDate.value) {
      selectedDate.value = d
      void loadLogsForDate(d)
    }
  },
)

function selectDate(date: string) {
  selectedDate.value = date
  runIdFilter.value = ''
  void loadLogsForDate(date)
}

defineExpose({ loadItems })
onMounted(loadItems)
</script>

<template>
  <div class="page active">
    <div class="two-pane">
      <!-- Left: dates rail -->
      <div class="list-pane" style="width:280px; min-width:280px;">
        <div class="list-pane-header">
          <div class="list-pane-title">采集日志日期</div>
          <button class="btn-secondary" style="padding:4px 10px; font-size:11px;" :disabled="loadingDates" @click="loadItems">
            刷新
          </button>
        </div>

        <div class="item-list">
          <div v-if="loadingDates" class="p-8 text-center text-xs text-text-muted">加载日期中...</div>
          <div v-else-if="!error && dateSummaries.length === 0" class="p-8 text-center text-xs text-text-dim">暂无采集日志</div>
          <div
            v-for="summary in dateSummaries"
            :key="summary.date"
            :class="['content-card', selectedDate === summary.date ? 'active' : '']"
            @click="selectDate(summary.date)"
          >
            <div class="card-top">
              <div class="card-title font-mono">{{ summary.date }}</div>
              <span class="card-tag font-mono">{{ summary.total }} 次</span>
            </div>
            <div class="text-[11px] text-text-muted mt-1">{{ summarizeDate(summary) }}</div>
          </div>
        </div>
      </div>

      <!-- Right: task logs -->
      <div class="detail-pane">
        <div class="detail-topbar">
          <div class="mini-stat">日期 <span class="mini-stat-val font-mono">{{ selectedDate || '-' }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">总任务 <span class="mini-stat-val">{{ selectedSummary?.total ?? '—' }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">成功 <span class="mini-stat-val" style="color:var(--green)">{{ selectedSummary?.success ?? '—' }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">失败 <span class="mini-stat-val" style="color:var(--red)">{{ selectedSummary?.failed ?? '—' }}</span></div>
          <div class="flex-1"></div>
          <button v-if="runIdFilter" class="btn-secondary" style="padding:4px 10px; font-size:11px;" @click="runIdFilter = ''">
            清除批次筛选 ({{ runIdFilter.slice(0, 8) }}) ×
          </button>
        </div>

        <div class="detail-header">
          <div class="detail-title-row">
            <div class="detail-title">Octopus 采集运行日志</div>
            <span class="card-tag font-mono">{{ error || loadingDates || loadingLogs ? '明细待核验' : filteredLogs.length + ' 条' }}</span>
          </div>
          <div class="detail-actions">
            <select v-model="statusFilter" class="form-select text-xs" style="width:120px; padding:6px 8px;">
              <option value="all">全部状态</option>
              <option value="success">成功</option>
              <option value="failed">失败</option>
              <option value="partial">部分成功</option>
              <option value="running">运行中</option>
              <option value="skipped">跳过</option>
            </select>
            <input v-model="search" class="form-input text-xs" style="width:200px; padding:6px 10px;" placeholder="搜索渠道或错误信息...">
          </div>
        </div>

        <div class="detail-body">
          <ReadNotice v-if="error" title="采集日志暂时无法读取" :detail="error" @retry="loadItems" />
          <div v-else-if="loadingDates || loadingLogs" class="text-center py-10 text-xs text-text-muted">加载日志中...</div>
          <div v-else-if="filteredLogs.length === 0" class="text-center py-10 text-xs text-text-dim">当前筛选条件下无日志记录</div>

          <div
            v-for="row in filteredLogs"
            :key="row.id"
            class="content-block"
            :style="row.status === 'failed' ? 'border-color: rgba(232,88,88,0.35);' : ''"
          >
            <div class="flex items-start justify-between gap-4">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-sm font-bold text-text">{{ logTitle(row) }}</span>
                  <span :class="['card-tag', statusTagClass(row.status)]">{{ statusLabels[row.status] || row.status }}</span>
                  <span class="card-tag font-mono">{{ logScraper(row) }}</span>
                  <span v-if="row.sub_source_type" class="card-tag font-mono">{{ row.sub_source_type }}</span>
                </div>
                <div class="flex items-center gap-3 mt-1.5 text-[11px] font-mono text-text-dim flex-wrap">
                  <span>时间: {{ formatTime(row.created_date) }}</span>
                  <span>耗时: {{ formatDuration(row.duration_ms) }}</span>
                  <span v-if="(row.items_enriched ?? row.items_discovered ?? readNumber(row.result, 'items_count')) !== null">
                    items: {{ row.items_enriched ?? row.items_discovered ?? readNumber(row.result, 'items_count') }}
                  </span>
                  <span v-if="(row.items_written ?? readNumber(row.result, 'raw_items_affected')) !== null">
                    written: {{ row.items_written ?? readNumber(row.result, 'raw_items_affected') }}
                  </span>
                  <span v-if="row.stage">stage: {{ row.stage }}</span>
                  <span v-if="row.run_id">run: {{ row.run_id.slice(0, 8) }}</span>
                </div>
              </div>

              <a
                v-if="readText(row.result, 'github_run_url')"
                :href="readText(row.result, 'github_run_url')"
                target="_blank"
                rel="noopener noreferrer"
                class="btn-secondary flex-shrink-0"
                style="padding:4px 10px; font-size:11px; text-decoration:none;"
              >
                Actions ↗
              </a>
            </div>

            <div v-if="row.error_message" class="mt-2.5 p-2.5 rounded-lg text-xs font-mono text-red bg-bg border border-border whitespace-pre-wrap">
              {{ row.error_message }}
            </div>

            <details class="mt-2.5">
              <summary class="text-xs font-mono text-text-muted cursor-pointer select-none">展开执行详情 JSON</summary>
              <pre class="font-mono text-[11px] text-text-muted bg-bg p-3 rounded-lg border border-border mt-2 overflow-auto max-h-[300px]">{{ JSON.stringify({
                run_id: row.run_id ?? null,
                github_run_id: row.github_run_id ?? null,
                stage: row.stage ?? null,
                items_discovered: row.items_discovered ?? null,
                items_filtered: row.items_filtered ?? null,
                items_enriched: row.items_enriched ?? null,
                items_written: row.items_written ?? null,
                result: row.result || {},
                error_logs: row.error_logs,
                config_snapshot: row.config_snapshot,
              }, null, 2) }}</pre>
            </details>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
