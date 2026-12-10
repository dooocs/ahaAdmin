<script setup lang="ts">
import ReadNotice from "@/components/ReadNotice.vue"
import { computed, onMounted, ref, shallowReactive, shallowRef } from 'vue'
import { useSupabase } from '@/composables/useSupabase'
import { useToast } from '@/composables/useToast'
import {
  listOctopusPipelineRuns,
  listOctopusPipelines,
  listOctopusScraperConfigs,
  setOctopusPipelineEnabled,
} from '@/composables/useOctopus'
import type { JsonValue, PipelineRow, PipelineRunRow, ScraperConfigRow } from '@/types/octopus'
import ToggleSwitch from '@/components/ToggleSwitch.vue'

const emit = defineEmits<{ navigate: [tab: string] }>()

const { supabase } = useSupabase()
const { showToast } = useToast()

const pipelines = shallowRef<PipelineRow[]>([])
const configs = shallowRef<ScraperConfigRow[]>([])
const runsByPipeline = shallowReactive<Record<string, PipelineRunRow[] | null>>({})
const loading = ref(false)
const busyId = ref<string | null>(null)
const error = ref('')

const statusLabels: Record<string, string> = {
  running: '运行中',
  success: '成功',
  partial: '部分成功',
  failed: '失败',
}

const configNameById = computed(() => {
  const map = new Map<string, string>()
  for (const c of configs.value) map.set(c.id, c.name)
  return map
})

function configName(id: string) {
  return configNameById.value.get(id) || `配置 ${id.slice(0, 8)}`
}

function asObject(val: JsonValue | undefined): Record<string, JsonValue> {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, JsonValue>) : {}
}

function asList(val: JsonValue | undefined): string[] {
  return Array.isArray(val) ? val.map((item) => String(item)) : []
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

function formatDuration(run: PipelineRunRow) {
  if (!run.finished_at) return '-'
  const ms = new Date(run.finished_at).getTime() - new Date(run.started_at).getTime()
  return Number.isFinite(ms) ? `${Math.max(0, Math.round(ms / 1000))}s` : '-'
}

function summaryText(summary: Record<string, JsonValue>) {
  const parts: string[] = []
  const pick = (key: string, label: string) => {
    if (typeof summary[key] === 'number') parts.push(`${label} ${summary[key]}`)
  }
  pick('posts', '帖子')
  pick('translated', '新翻译')
  pick('translations_reused', '复用')
  pick('no_translation_needed', '无需翻译')
  if (typeof summary.failed === 'number' && summary.failed > 0) parts.push(`失败 ${summary.failed}`)
  const llm = asObject(summary.llm)
  if (typeof llm.prompt_tokens === 'number') {
    const completion = typeof llm.completion_tokens === 'number' ? llm.completion_tokens : 0
    parts.push(`tokens ${llm.prompt_tokens}+${completion}`)
  }
  return parts.join(' · ') || '-'
}

function statusTagClass(status: string) {
  if (status === 'success') return 'tag-done'
  if (status === 'failed') return 'tag-fail'
  if (status === 'partial') return 'tag-pending'
  return 'tag-processing'
}

async function loadItems() {
  loading.value = true
  error.value = ''
  try {
    const [pipelineRows, configRows] = await Promise.all([
      listOctopusPipelines(supabase.value),
      listOctopusScraperConfigs(supabase.value).catch(() => []),
    ])
    pipelines.value = pipelineRows
    configs.value = configRows

    await Promise.all(
      pipelineRows.map(async (p) => {
        try {
          runsByPipeline[p.id] = await listOctopusPipelineRuns(supabase.value, p.id, 10)
        } catch {
          runsByPipeline[p.id] = null
        }
      }),
    )
  } catch (e: any) {
    error.value = e?.message || String(e)
    showToast(error.value)
  } finally {
    loading.value = false
  }
}

async function togglePipeline(pipeline: PipelineRow, enabled: boolean) {
  busyId.value = pipeline.id
  try {
    await setOctopusPipelineEnabled(supabase.value, pipeline.id, enabled)
    pipelines.value = pipelines.value.map((item) => (item.id === pipeline.id ? { ...item, enabled } : item))
    showToast(`${pipeline.name} 已${enabled ? '启用' : '停用'}`)
  } catch (e: any) {
    showToast(e?.message || String(e))
  } finally {
    busyId.value = null
  }
}

defineExpose({ loadItems })
onMounted(loadItems)
</script>

<template>
  <div class="page active">
    <div class="flex flex-col h-full w-full bg-dark-bg overflow-hidden">
      <div class="flex items-center justify-between px-7 py-5 border-b border-border bg-surface">
        <div>
          <h2 class="text-xl font-extrabold text-text tracking-tight">Octopus 加工流程</h2>
          <p class="text-xs text-text-dim mt-1">管理 feed_digest 等加工流程的启停、依赖源与最近运行记录</p>
        </div>
        <button class="btn-secondary" :disabled="loading" @click="loadItems">
          {{ loading ? '加载中...' : '刷新' }}
        </button>
      </div>

      <div class="flex-1 overflow-y-auto px-7 py-5">
        <ReadNotice v-if="error" title="加工流程暂时无法读取" :detail="error" @retry="loadItems" />
        <div v-if="loading && pipelines.length === 0" class="text-center py-12 text-xs text-text-muted">
          读取加工流程中...
        </div>
        <div v-else-if="!error && pipelines.length === 0" class="text-center py-12 text-xs text-text-dim">
          暂无加工流程配置
        </div>

        <div v-for="pipeline in pipelines" :key="pipeline.id" class="content-block">
          <!-- Legacy daily handoff -->
          <template v-if="pipeline.kind === 'aha_daily_handoff'">
            <div class="flex items-center justify-between gap-4 mb-3">
              <div>
                <div class="flex items-center gap-2">
                  <span class="text-base font-bold text-text">历史日报交接</span>
                  <span class="card-tag font-mono">{{ pipeline.slug }}</span>
                </div>
                <p class="text-xs text-text-dim mt-1">已迁移至 Sync 日报订阅机制，下方仅展示历史交接运行记录。</p>
              </div>
              <button class="btn-secondary" @click="emit('navigate', 'scrapers')">前往日报订阅 →</button>
            </div>
          </template>

          <!-- Active Octopus processing pipelines -->
          <template v-else>
            <div class="flex items-start justify-between gap-4 mb-4">
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-base font-bold text-text">{{ pipeline.name }}</span>
                  <span :class="['card-tag', pipeline.enabled ? 'tag-done' : '']">{{ pipeline.enabled ? '启用' : '停用' }}</span>
                  <span class="card-tag font-mono">{{ pipeline.slug }}</span>
                  <span class="card-tag font-mono">{{ pipeline.kind }}</span>
                </div>
                <div class="text-[11px] font-mono text-text-dim mt-1">
                  更新于 {{ formatTime(pipeline.updated_date) }}
                </div>
              </div>
              <div class="flex items-center gap-2">
                <ToggleSwitch
                  :model-value="pipeline.enabled"
                  @update:model-value="(val: boolean) => togglePipeline(pipeline, val)"
                />
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4 text-xs">
              <div class="bg-bg border border-border rounded-lg p-3">
                <div class="text-[10px] font-mono uppercase text-text-dim mb-1.5">读取来源</div>
                <div class="flex flex-wrap gap-1">
                  <span
                    v-for="sub in asList(asObject(pipeline.input?.selector).sub_source_types)"
                    :key="sub"
                    class="card-tag font-mono"
                  >{{ sub }}</span>
                  <span
                    v-if="typeof asObject(pipeline.input?.selector).window_hours === 'number'"
                    class="text-text-muted font-mono ml-1"
                  >最近 {{ asObject(pipeline.input?.selector).window_hours }}h</span>
                </div>
              </div>

              <div class="bg-bg border border-border rounded-lg p-3">
                <div class="text-[10px] font-mono uppercase text-text-dim mb-1.5">依赖的采集配置</div>
                <div class="flex flex-wrap gap-1">
                  <span v-if="!Array.isArray(pipeline.octp_pipeline_sources)" class="text-text-dim">依赖暂时无法核对</span>
                  <span v-else-if="!pipeline.octp_pipeline_sources.length" class="text-text-dim">无</span>
                  <span
                    v-for="src in (pipeline.octp_pipeline_sources || [])"
                    :key="src.scraper_config_id"
                    class="card-tag"
                  >{{ configName(src.scraper_config_id) }}</span>
                </div>
              </div>

              <div class="bg-bg border border-border rounded-lg p-3">
                <div class="text-[10px] font-mono uppercase text-text-dim mb-1.5">模型与版本</div>
                <div class="flex items-center gap-2 font-mono text-text">
                  <span>{{ String(asObject(pipeline.input?.llm).model || '-') }}</span>
                  <span v-if="pipeline.input?.prompt_version !== undefined" class="card-tag">
                    prompt v{{ String(pipeline.input.prompt_version) }}
                  </span>
                </div>
              </div>
            </div>
          </template>

          <!-- Runs table -->
          <div>
            <div class="text-[11px] font-mono uppercase tracking-wider text-text-dim mb-2">
              最近运行记录 ({{ runsByPipeline[pipeline.id]?.length ?? '—' }})
            </div>
            <div v-if="!runsByPipeline[pipeline.id]" class="read-caption">{{ loading ? '正在读取运行记录…' : '运行记录暂不可用' }}</div>
            <div v-else-if="!runsByPipeline[pipeline.id]?.length" class="text-xs text-text-dim py-2">
              还没有运行记录
            </div>
            <div v-else class="overflow-x-auto">
              <table class="w-full text-xs" style="border-collapse:separate; border-spacing:0 4px;">
                <thead>
                  <tr class="text-left text-text-dim text-[10px] uppercase tracking-wider font-mono">
                    <th class="px-3 pb-1">开始时间</th>
                    <th class="px-3 pb-1">状态</th>
                    <th class="px-3 pb-1">耗时</th>
                    <th class="px-3 pb-1">结果摘要</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="run in runsByPipeline[pipeline.id]" :key="run.id" class="bg-surface2">
                    <td class="px-3 py-2 font-mono text-text-muted">{{ formatTime(run.started_at) }}</td>
                    <td class="px-3 py-2">
                      <span :class="['card-tag', statusTagClass(run.status)]">{{ statusLabels[run.status] || run.status }}</span>
                    </td>
                    <td class="px-3 py-2 font-mono text-text-dim">{{ formatDuration(run) }}</td>
                    <td class="px-3 py-2 font-mono" :class="run.status === 'failed' ? 'text-red' : 'text-text-muted'" :title="run.error_message || undefined">
                      {{ run.status === 'failed' ? (run.error_message || '失败') : summaryText(run.summary || {}) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
