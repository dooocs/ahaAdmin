<script setup lang="ts">
import ReadNotice from "@/components/ReadNotice.vue"
import { computed, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { useSupabase } from '@/composables/useSupabase'
import { useToast } from '@/composables/useToast'
import {
  archiveOctopusScraperConfig,
  getPipelineReferences,
  listOctopusItemTypes,
  listOctopusPipelines,
  listOctopusScraperConfigs,
  octopusChannels,
  saveOctopusScraperConfig,
  setOctopusScraperConfigEnabled,
  validateArticleContext,
  validateFourPartInput,
} from '@/composables/useOctopus'
import type { ItemTypeRow, JsonValue, PipelineRow, ScraperChannel, ScraperConfigRow } from '@/types/octopus'
import ToggleSwitch from '@/components/ToggleSwitch.vue'
import ModalWrapper from '@/components/ModalWrapper.vue'
import EmptyState from '@/components/EmptyState.vue'

const { supabase } = useSupabase()
const { showToast } = useToast()

const configs = shallowRef<ScraperConfigRow[]>([])
const itemTypes = shallowRef<ItemTypeRow[]>([])
const pipelines = shallowRef<PipelineRow[]>([])
const loading = ref(false)
const busyId = ref<string | null>(null)
const error = ref('')
const dependencyError = ref('')
const search = ref('')
const viewMode = ref<'channel' | 'effective'>('channel')
const selectedType = ref(octopusChannels[0]?.type || '')
const collapsedGroups = ref<Set<string>>(new Set())

const emit = defineEmits<{ count: [value: number] }>()

function titleizeScraper(scraper: string) {
  return scraper
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function channelFromConfig(row: ScraperConfigRow): ScraperChannel {
  return {
    type: row.scraper,
    label: titleizeScraper(row.scraper),
    group: 'Configured',
    sourceType: row.source_type,
    itemType: row.item_type,
    description: '从现有配置迁移的抓取器。',
    defaultInput: {},
    inputSchemaVersion: row.input_schema_version || 1,
    inputSchema: {},
    requiredSecrets: [],
    supportedEnrichers: [],
    hint: '{ source, fetch, filters, enrich }',
  }
}

const allChannels = computed(() => {
  const map = new Map<string, ScraperChannel>()
  for (const ch of octopusChannels) map.set(ch.type, ch)
  for (const row of configs.value) {
    if (!map.has(row.scraper)) map.set(row.scraper, channelFromConfig(row))
  }
  return Array.from(map.values())
})

const channelsByGroup = computed(() => {
  const groups = new Map<string, ScraperChannel[]>()
  for (const ch of allChannels.value) {
    const list = groups.get(ch.itemType) || []
    list.push(ch)
    groups.set(ch.itemType, list)
  }
  return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b))
})

const selectedChannel = computed(
  () => allChannels.value.find((ch) => ch.type === selectedType.value) || allChannels.value[0],
)

const references = computed(() => getPipelineReferences(pipelines.value))

const stats = computed(() => ({
  total: configs.value.length,
  enabled: configs.value.filter((c) => c.enabled).length,
  daily: configs.value.filter((c) => c.enabled && c.collection_schedule === 'daily').length,
  channels: new Set(configs.value.map((c) => c.scraper)).size,
}))

watch(() => stats.value.enabled, (val) => emit('count', val))

const selectedConfigs = computed(() => {
  const q = search.value.trim().toLowerCase()
  return configs.value
    .filter((c) => c.scraper === selectedType.value)
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.sub_source_type.toLowerCase().includes(q))
    .sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name))
})

const effectiveConfigs = computed(() => {
  const q = search.value.trim().toLowerCase()
  return configs.value
    .filter((c) => c.enabled)
    .filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.scraper.toLowerCase().includes(q) ||
        c.sub_source_type.toLowerCase().includes(q),
    )
    .sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name))
})

const effectiveRuntimeJson = computed(() =>
  JSON.stringify(
    effectiveConfigs.value.map((row) => ({
      type: row.scraper,
      name: row.name,
      enabled: row.enabled,
      collection_schedule: row.collection_schedule || null,
      source_type: row.source_type,
      sub_source_type: row.sub_source_type,
      item_type: row.item_type,
      input_schema_version: row.input_schema_version || 1,
      config: row.input,
    })),
    null,
    2,
  ),
)

function countEnabledByScraper(scraper: string, itemType: string) {
  return configs.value.filter((c) => c.scraper === scraper && c.item_type === itemType && c.enabled).length
}

function countByScraper(scraper: string, itemType: string) {
  return configs.value.filter((c) => c.scraper === scraper && c.item_type === itemType).length
}

function countEnabledByGroup(itemType: string) {
  return configs.value.filter((c) => c.item_type === itemType && c.enabled).length
}

function countByGroup(itemType: string) {
  return configs.value.filter((c) => c.item_type === itemType).length
}

function toggleGroup(itemType: string) {
  const next = new Set(collapsedGroups.value)
  if (next.has(itemType)) next.delete(itemType)
  else next.add(itemType)
  collapsedGroups.value = next
}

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

async function loadItems() {
  loading.value = true
  error.value = ''
  dependencyError.value = ''
  try {
    const [rows, types, pipelineRows] = await Promise.all([
      listOctopusScraperConfigs(supabase.value),
      listOctopusItemTypes(supabase.value),
      listOctopusPipelines(supabase.value).catch((cause) => {
        dependencyError.value = cause?.message || String(cause)
        return []
      }),
    ])
    configs.value = rows
    itemTypes.value = types
    pipelines.value = pipelineRows
    if (pipelineRows.some(row => !Array.isArray(row.octp_pipeline_sources))) dependencyError.value = '暂时无法核对采集源被哪些流程引用。'
    if (!selectedType.value && allChannels.value.length > 0) {
      selectedType.value = allChannels.value[0].type
    }
  } catch (e: any) {
    error.value = e.message || String(e)
    showToast(error.value)
  } finally {
    loading.value = false
  }
}

async function toggleEnabled(row: ScraperConfigRow, enabled: boolean) {
  busyId.value = row.id
  try {
    await setOctopusScraperConfigEnabled(supabase.value, row.id, enabled)
    configs.value = configs.value.map((item) => (item.id === row.id ? { ...item, enabled } : item))
    showToast(`${row.name} 已${enabled ? '启用' : '停用'}`)
  } catch (e: any) {
    showToast(e.message || String(e))
  } finally {
    busyId.value = null
  }
}

async function archiveRow(row: ScraperConfigRow) {
  if (loading.value || dependencyError.value || error.value) return
  const dependents = references.value.get(row.id) || []
  if (dependents.length > 0) {
    alert(
      `"${row.name}" 被加工流程 ${dependents.map((p) => `"${p.name}"`).join('、')} 依赖，不能归档。\n` +
        '可以先停用它；要彻底移除，请先在加工流程中解除依赖。',
    )
    return
  }
  if (!confirm(`确定归档 "${row.name}" 吗？归档后会立即停用并从列表隐藏，历史采集记录仍会保留。`)) return
  busyId.value = row.id
  try {
    await archiveOctopusScraperConfig(supabase.value, row.id)
    configs.value = configs.value.filter((item) => item.id !== row.id)
    showToast(`已归档 ${row.name}`)
  } catch (e: any) {
    showToast(e.message || String(e))
  } finally {
    busyId.value = null
  }
}

async function copyText(text: string, label = '已复制') {
  try {
    await navigator.clipboard.writeText(text)
    showToast(label)
  } catch {
    showToast('复制失败')
  }
}

// Create / Edit Modal
const modal = reactive({
  show: false,
  isNew: true,
  saving: false,
  error: '',
  id: undefined as string | undefined,
  name: '',
  scraper: '',
  priority: 10,
  enabled: true,
  daily: false,
  sourceType: '',
  subSourceType: '',
  itemType: '',
  jsonText: '',
  articleContextText: '{}',
})

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function defaultNameFor(ch: ScraperChannel) {
  return ch.type === 'rss' ? 'New RSS Source' : ch.label
}

function openCreate(channel?: ScraperChannel) {
  const ch = channel || selectedChannel.value || allChannels.value[0]
  if (!ch) return
  const nextName = defaultNameFor(ch)
  modal.isNew = true
  modal.id = undefined
  modal.scraper = ch.type
  modal.name = nextName
  modal.priority = 10
  modal.enabled = true
  modal.daily = false
  modal.sourceType = ch.sourceType
  modal.subSourceType = slugify(nextName) || ch.type
  modal.itemType = ch.itemType
  modal.jsonText = JSON.stringify(ch.defaultInput, null, 2)
  modal.articleContextText = '{}'
  modal.error = ''
  modal.show = true
}

function openEdit(row: ScraperConfigRow) {
  modal.isNew = false
  modal.id = row.id
  modal.scraper = row.scraper
  modal.name = row.name
  modal.priority = row.priority ?? 10
  modal.enabled = row.enabled
  modal.daily = row.collection_schedule === 'daily'
  modal.sourceType = row.source_type
  modal.subSourceType = row.sub_source_type
  modal.itemType = row.item_type
  modal.jsonText = JSON.stringify(row.input || {}, null, 2)
  modal.articleContextText = JSON.stringify(row.article_context || {}, null, 2)
  modal.error = ''
  modal.show = true
}

function handleScraperChange() {
  if (!modal.isNew) return
  const ch = allChannels.value.find((item) => item.type === modal.scraper)
  if (!ch) return
  const nextName = defaultNameFor(ch)
  modal.name = nextName
  modal.sourceType = ch.sourceType
  modal.subSourceType = slugify(nextName) || ch.type
  modal.itemType = ch.itemType
  modal.jsonText = JSON.stringify(ch.defaultInput, null, 2)
}

async function saveModal() {
  modal.error = ''
  let parsedInput: unknown
  let parsedContext: unknown
  try {
    parsedInput = JSON.parse(modal.jsonText)
    parsedContext = JSON.parse(modal.articleContextText)
  } catch (e: any) {
    modal.error = `JSON 格式错误: ${e.message}`
    return
  }

  const contextErr = validateArticleContext(parsedContext)
  if (contextErr) {
    modal.error = contextErr
    return
  }

  if (!modal.name.trim()) { modal.error = '名称不能为空'; return }
  if (!modal.scraper.trim()) { modal.error = '抓取器不能为空'; return }
  if (!modal.sourceType.trim()) { modal.error = 'source_type 不能为空'; return }
  if (!modal.subSourceType.trim()) { modal.error = 'sub_source_type 不能为空'; return }
  if (!modal.itemType.trim()) { modal.error = 'item_type 不能为空'; return }
  if (!parsedInput || typeof parsedInput !== 'object' || Array.isArray(parsedInput)) {
    modal.error = 'Input 必须是一个 JSON object'
    return
  }

  const structureErr = validateFourPartInput(parsedInput as Record<string, JsonValue>)
  if (structureErr) {
    modal.error = structureErr
    return
  }

  const activeCh = allChannels.value.find((c) => c.type === modal.scraper)
  modal.saving = true
  try {
    await saveOctopusScraperConfig(supabase.value, {
      id: modal.id,
      name: modal.name.trim(),
      scraper: modal.scraper.trim(),
      enabled: modal.enabled,
      collection_schedule: modal.daily ? 'daily' : null,
      article_context: parsedContext as Record<string, JsonValue>,
      priority: Number(modal.priority) || 0,
      source_type: modal.sourceType.trim(),
      sub_source_type: modal.subSourceType.trim(),
      item_type: modal.itemType.trim(),
      input_schema_version: activeCh?.inputSchemaVersion || 1,
      input: parsedInput as Record<string, JsonValue>,
    })
    modal.show = false
    showToast(modal.isNew ? '采集配置已创建' : '采集配置已更新')
    await loadItems()
  } catch (e: any) {
    modal.error = e.message || String(e)
  } finally {
    modal.saving = false
  }
}

defineExpose({ loadItems })
onMounted(loadItems)
</script>

<template>
  <div class="page active">
    <div class="two-pane">
      <!-- Left: channel groups -->
      <div class="list-pane" style="width:300px; min-width:300px;">
        <div class="list-pane-header">
          <div>
            <div class="list-pane-title">Octopus 采集源</div>
            <div class="text-[11px] font-mono text-text-dim mt-0.5">
              启用 {{ loading || error ? '—' : stats.enabled }}/{{ loading || error ? '—' : stats.total }} · 每日 {{ loading || error ? '—' : stats.daily }}
            </div>
          </div>
          <button class="btn-new" @click="openCreate()">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            新建
          </button>
        </div>

        <div class="px-3 py-2 border-b border-border flex gap-1.5">
          <button
            class="flex-1 text-xs font-semibold py-1.5 px-2 rounded-md transition-colors cursor-pointer"
            :style="viewMode === 'channel' ? 'background:var(--accent-glow); color:var(--accent-bright);' : 'color:var(--text-muted);'"
            @click="viewMode = 'channel'"
          >
            按渠道管理
          </button>
          <button
            class="flex-1 text-xs font-semibold py-1.5 px-2 rounded-md transition-colors cursor-pointer"
            :style="viewMode === 'effective' ? 'background:var(--green-glow); color:var(--green);' : 'color:var(--text-muted);'"
            @click="viewMode = 'effective'"
          >
            生效总览 ({{ loading || error ? '—' : stats.enabled }})
          </button>
        </div>

        <div class="item-list">
          <div v-for="[itemType, groupChannels] in channelsByGroup" :key="itemType" class="mb-2">
            <button
              type="button"
              class="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] font-mono uppercase tracking-wider text-text-muted hover:text-text cursor-pointer"
              @click="toggleGroup(itemType)"
            >
              <span class="flex items-center gap-1.5">
                <span>{{ collapsedGroups.has(itemType) ? '▸' : '▾' }}</span>
                <span>{{ itemType }}</span>
              </span>
              <span class="text-[10px] text-text-dim">{{ loading || error ? '—' : countEnabledByGroup(itemType) }}/{{ loading || error ? '—' : countByGroup(itemType) }}</span>
            </button>

            <div v-if="!collapsedGroups.has(itemType)" class="flex flex-col gap-1 mt-0.5">
              <div
                v-for="ch in groupChannels"
                :key="ch.type"
                :class="['content-card', viewMode === 'channel' && selectedType === ch.type ? 'active' : '']"
                style="padding: 9px 11px; margin-bottom: 0;"
                @click="selectedType = ch.type; viewMode = 'channel'"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs font-semibold text-text truncate">{{ ch.label }}</span>
                  <span class="text-[10px] font-mono text-text-muted">
                    {{ loading || error ? '—' : countEnabledByScraper(ch.type, ch.itemType) }}/{{ loading || error ? '—' : countByScraper(ch.type, ch.itemType) }}
                  </span>
                </div>
                <div class="text-[10px] font-mono text-text-dim mt-0.5 truncate">{{ ch.type }}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Right: channel configs OR effective view -->
      <div class="detail-pane">
        <div class="detail-topbar">
          <div class="mini-stat">总配置 <span class="mini-stat-val">{{ loading || error ? '—' : stats.total }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">启用中 <span class="mini-stat-val" style="color:var(--green)">{{ loading || error ? '—' : stats.enabled }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">每日采集 <span class="mini-stat-val" style="color:var(--blue)">{{ loading || error ? '—' : stats.daily }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">渠道类型 <span class="mini-stat-val">{{ loading || error ? '—' : stats.channels }}</span></div>
          <div class="flex-1"></div>
          <button class="btn-secondary" @click="loadItems" :disabled="loading">{{ loading ? '加载中...' : '刷新' }}</button>
        </div>

        <ReadNotice v-if="error" title="采集源配置暂时无法读取" :detail="error" @retry="loadItems" />
        <ReadNotice v-else-if="dependencyError" title="流程依赖暂时无法核对" :detail="dependencyError" @retry="loadItems" />
        <!-- Effective View -->
        <template v-if="!error && viewMode === 'effective'">
          <div class="detail-header">
            <div class="detail-title-row">
              <div class="detail-title">当前生效的采集配置</div>
              <span class="status-badge"><div class="dot-live"></div> {{ effectiveConfigs.length }} 条启用</span>
            </div>
            <div class="detail-actions">
              <input v-model="search" class="form-input" style="width:220px; padding:6px 10px; font-size:12px;" placeholder="搜索名称 / 渠道 / sub_source">
              <button class="btn-secondary" @click="copyText(effectiveRuntimeJson, '已复制生效配置 JSON')">复制 JSON</button>
            </div>
          </div>
          <div class="detail-body">
            <div class="content-block">
              <div class="block-label">启用列表 ({{ effectiveConfigs.length }})</div>
              <div class="overflow-x-auto">
                <table class="w-full text-xs" style="border-collapse:separate; border-spacing:0 4px;">
                  <thead>
                    <tr class="text-left text-text-dim text-[10px] uppercase tracking-wider font-mono">
                      <th class="px-3 pb-1">优先级</th>
                      <th class="px-3 pb-1">名称</th>
                      <th class="px-3 pb-1">抓取器</th>
                      <th class="px-3 pb-1">sub_source_type</th>
                      <th class="px-3 pb-1">调度</th>
                      <th class="px-3 pb-1">更新时间</th>
                      <th class="px-3 pb-1">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in effectiveConfigs" :key="row.id" class="bg-surface2">
                      <td class="px-3 py-2 font-mono text-text-muted">{{ row.priority }}</td>
                      <td class="px-3 py-2 font-semibold text-text">{{ row.name }}</td>
                      <td class="px-3 py-2 font-mono text-text-muted">{{ row.scraper }}</td>
                      <td class="px-3 py-2 font-mono text-accent-bright">{{ row.sub_source_type }}</td>
                      <td class="px-3 py-2">
                        <span v-if="row.collection_schedule === 'daily'" class="card-tag tag-done">每日</span>
                        <span v-else class="card-tag">其他</span>
                      </td>
                      <td class="px-3 py-2 font-mono text-text-dim">{{ formatTime(row.updated_date) }}</td>
                      <td class="px-3 py-2">
                        <button class="btn-secondary" style="padding:3px 10px; font-size:11px;" @click="openEdit(row)">编辑</button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
            <div class="content-block">
              <div class="block-label">Runtime JSON 预览</div>
              <pre class="font-mono text-[11px] text-text-muted bg-bg p-4 rounded-lg border border-border max-h-[420px] overflow-auto whitespace-pre-wrap">{{ effectiveRuntimeJson }}</pre>
            </div>
          </div>
        </template>

        <!-- Channel View -->
        <template v-else-if="selectedChannel">
          <div class="detail-header">
            <div>
              <div class="detail-title-row">
                <div class="detail-title">{{ selectedChannel.label }}</div>
                <span class="card-tag font-mono">{{ selectedChannel.type }}</span>
                <span class="card-tag font-mono">{{ selectedChannel.itemType }}</span>
              </div>
              <p class="text-xs text-text-muted mt-1">{{ selectedChannel.description }}</p>
            </div>
            <div class="detail-actions">
              <input v-model="search" class="form-input" style="width:190px; padding:6px 10px; font-size:12px;" placeholder="筛选配置...">
              <button class="btn-primary" @click="openCreate(selectedChannel)">新增配置</button>
            </div>
          </div>

          <div class="detail-body">
            <div v-if="selectedChannel.requiredSecrets.length || selectedChannel.supportedEnrichers.length" class="content-block">
              <div class="flex flex-wrap gap-6 text-xs">
                <div v-if="selectedChannel.requiredSecrets.length">
                  <span class="text-text-dim font-mono mr-2">Secrets:</span>
                  <span v-for="sec in selectedChannel.requiredSecrets" :key="sec" class="card-tag font-mono mr-1">{{ sec }}</span>
                </div>
                <div v-if="selectedChannel.supportedEnrichers.length">
                  <span class="text-text-dim font-mono mr-2">Enrichers:</span>
                  <span v-for="enr in selectedChannel.supportedEnrichers" :key="enr" class="card-tag font-mono mr-1">{{ enr }}</span>
                </div>
              </div>
            </div>

            <div v-if="selectedConfigs.length === 0 && !loading && !error" class="content-block text-center py-10 text-text-dim text-xs">
              当前渠道下暂无配置，点击右上角「新增配置」创建。
            </div>

            <div v-for="row in selectedConfigs" :key="row.id" class="content-block">
              <div class="flex items-start justify-between gap-4">
                <div class="min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="text-sm font-bold text-text">{{ row.name }}</span>
                    <span :class="['card-tag', row.enabled ? 'tag-done' : '']">{{ row.enabled ? '启用' : '停用' }}</span>
                    <span v-if="row.collection_schedule === 'daily'" class="card-tag tag-processing">每日采集</span>
                    <span class="card-tag font-mono">P{{ row.priority }}</span>
                    <span v-for="dep in (references.get(row.id) || [])" :key="dep.id" class="card-tag" style="color:var(--orange); border-color:rgba(245,166,35,0.35);">
                      依赖: {{ dep.name }}
                    </span>
                  </div>
                  <div class="flex items-center gap-3 mt-1.5 text-[11px] font-mono text-text-dim flex-wrap">
                    <span>source: {{ row.source_type }}</span>
                    <span>sub_source: {{ row.sub_source_type }}</span>
                    <span>item_type: {{ row.item_type }}</span>
                    <span>更新: {{ formatTime(row.updated_date) }}</span>
                  </div>
                </div>
                <div class="flex items-center gap-2 flex-shrink-0">
                  <ToggleSwitch
                    :model-value="row.enabled"
                    @update:model-value="(val: boolean) => toggleEnabled(row, val)"
                  />
                  <button class="btn-secondary" :disabled="busyId === row.id" @click="openEdit(row)">编辑</button>
                  <button class="btn-danger" :disabled="busyId === row.id || loading || !!dependencyError || !!error" @click="archiveRow(row)">归档</button>
                </div>
              </div>

              <details class="mt-3">
                <summary class="text-xs text-text-muted cursor-pointer font-mono select-none">查看 Input & 采集选项 JSON</summary>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
                  <div>
                    <div class="text-[10px] font-mono text-text-dim mb-1">input</div>
                    <pre class="font-mono text-[11px] text-text-muted bg-bg p-3 rounded-lg border border-border overflow-auto max-h-[260px]">{{ JSON.stringify(row.input || {}, null, 2) }}</pre>
                  </div>
                  <div>
                    <div class="text-[10px] font-mono text-text-dim mb-1">article_context</div>
                    <pre class="font-mono text-[11px] text-text-muted bg-bg p-3 rounded-lg border border-border overflow-auto max-h-[260px]">{{ JSON.stringify(row.article_context || {}, null, 2) }}</pre>
                  </div>
                </div>
              </details>
            </div>
          </div>
        </template>

        <EmptyState v-else title="请选择采集渠道" />
      </div>
    </div>

    <!-- Config Modal -->
    <ModalWrapper :show="modal.show" width="720px" @close="modal.show = false">
      <div class="modal-title">{{ modal.isNew ? '新增采集配置' : '编辑采集配置' }}</div>
      <div class="modal-form">
        <div class="form-row form-row-2">
          <div class="form-group">
            <label class="form-label">名称</label>
            <input v-model="modal.name" type="text" class="form-input" placeholder="显示名称">
          </div>
          <div class="form-group">
            <label class="form-label">抓取器 (scraper)</label>
            <select v-model="modal.scraper" class="form-select" @change="handleScraperChange">
              <option v-for="ch in allChannels" :key="ch.type" :value="ch.type">{{ ch.label }} ({{ ch.type }})</option>
            </select>
          </div>
        </div>

        <div class="form-row form-row-3">
          <div class="form-group">
            <label class="form-label">source_type</label>
            <input v-model="modal.sourceType" type="text" class="form-input font-mono">
          </div>
          <div class="form-group">
            <label class="form-label">sub_source_type</label>
            <input v-model="modal.subSourceType" type="text" class="form-input font-mono">
          </div>
          <div class="form-group">
            <label class="form-label">item_type</label>
            <select v-model="modal.itemType" class="form-select font-mono">
              <option v-if="itemTypes.length === 0" :value="modal.itemType">{{ modal.itemType }}</option>
              <option v-for="it in itemTypes" :key="it.item_type" :value="it.item_type">{{ it.item_type }}</option>
            </select>
          </div>
        </div>

        <div class="form-row form-row-3">
          <div class="form-group">
            <label class="form-label">优先级 (0-999)</label>
            <input v-model.number="modal.priority" type="number" min="0" max="999" class="form-input">
          </div>
          <div class="form-toggle-row" style="align-self:end; padding-bottom:6px;">
            <span class="form-toggle-label">启用</span>
            <ToggleSwitch v-model="modal.enabled" />
          </div>
          <div class="form-toggle-row" style="align-self:end; padding-bottom:6px;">
            <span class="form-toggle-label">加入每日采集</span>
            <ToggleSwitch v-model="modal.daily" />
          </div>
        </div>

        <div class="form-group">
          <div class="flex items-center justify-between mb-1">
            <label class="form-label" style="margin-bottom:0">Input JSON ({ source, fetch, filters, enrich })</label>
            <button type="button" class="text-[11px] font-mono text-accent-bright cursor-pointer" @click="copyText(modal.jsonText, '已复制 Input JSON')">复制 JSON</button>
          </div>
          <textarea v-model="modal.jsonText" rows="12" class="form-textarea font-mono text-xs" spellcheck="false" style="line-height:1.6"></textarea>
        </div>

        <div class="form-group">
          <label class="form-label">正文、链接与媒体采集选项 (article_context)</label>
          <textarea v-model="modal.articleContextText" rows="4" class="form-textarea font-mono text-xs" spellcheck="false" style="line-height:1.6"></textarea>
        </div>

        <div v-if="modal.error" class="text-xs text-red font-mono">{{ modal.error }}</div>
      </div>

      <div class="modal-footer">
        <button class="btn-secondary" @click="modal.show = false">取消</button>
        <button class="btn-primary" :disabled="modal.saving" @click="saveModal">{{ modal.saving ? '保存中...' : '保存' }}</button>
      </div>
    </ModalWrapper>
  </div>
</template>
