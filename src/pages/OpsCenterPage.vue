<script setup lang="ts">
import { computed, onMounted, reactive, ref, shallowRef } from 'vue'
import { useSupabase } from '@/composables/useSupabase'
import { useToast } from '@/composables/useToast'
import {
  OPS_TASK_CARDS,
  cancelOpsRun,
  dispatchOpsTask,
  fetchOpsRuns,
  listAuditLogs,
  type AuditLogRow,
  type OpsRunItem,
  type OpsTaskCard,
} from '@/composables/useAdminOps'
import ToggleSwitch from '@/components/ToggleSwitch.vue'

const emit = defineEmits<{ navigate: [tab: string] }>()

const { supabase } = useSupabase()
const { showToast } = useToast()

// Today's health snapshot from Supabase tables directly
const health = reactive({
  loading: false,
  today: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10),
  octpSuccess: 0,
  octpFailed: 0,
  octpTotal: 0,
  latestPipelineRun: null as any,
  latestArchive: null as any,
  feedCount24h: 0,
  latestFeedAt: '',
})

// GitHub Actions runs + audit logs
const opsRuns = shallowRef<OpsRunItem[]>([])
const opsErrors = ref<Record<string, string>>({})
const auditLogs = shallowRef<AuditLogRow[]>([])
const loadingRuns = ref(false)
const opsServiceUnavailable = ref('')
const activeRepoFilter = ref('all')
const activeTaskGroup = ref<'octopus' | 'sync' | 'site'>('sync')
const dispatchingId = ref<string | null>(null)
const cancelingId = ref<number | null>(null)
const showAuditLogs = ref(false)

// Per-task input form state
const formState = reactive<Record<string, Record<string, any>>>({})
for (const card of OPS_TASK_CARDS) {
  formState[card.id] = {}
  for (const field of card.fields) {
    formState[card.id][field.key] = field.defaultValue
  }
}

const visibleTasks = computed(() => OPS_TASK_CARDS.filter((c) => c.group === activeTaskGroup.value))

const filteredRuns = computed(() => {
  if (activeRepoFilter.value === 'all') return opsRuns.value
  return opsRuns.value.filter((r) => r.repo === activeRepoFilter.value)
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

function runBadgeClass(run: OpsRunItem) {
  if (run.status !== 'completed') return 'tag-processing'
  if (run.conclusion === 'success') return 'tag-done'
  if (run.conclusion === 'cancelled' || run.conclusion === 'skipped') return 'tag-pending'
  return 'tag-fail'
}

function runStatusText(run: OpsRunItem) {
  if (run.status !== 'completed') return run.status === 'queued' ? '排队中' : '运行中'
  if (run.conclusion === 'success') return '成功'
  if (run.conclusion === 'failure') return '失败'
  if (run.conclusion === 'cancelled') return '已取消'
  return run.conclusion || run.status
}

async function loadHealth() {
  health.loading = true
  try {
    const today = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
    health.today = today
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

    const [tasksRes, pipeRes, archRes, feedRes] = await Promise.all([
      supabase.value.from('octp_scrape_tasks').select('status').eq('snapshot_date', today).limit(300),
      supabase.value.from('pipeline_runs').select('*').order('started_at', { ascending: false }).limit(1),
      supabase.value.from('daily_archives').select('*').order('snapshot_date', { ascending: false }).limit(1),
      supabase.value.from('proc_feed_posts').select('published_at').gte('published_at', since24h).order('published_at', { ascending: false }).limit(200),
    ])

    const taskRows = tasksRes.error ? [] : (tasksRes.data || [])
    health.octpTotal = taskRows.length
    health.octpSuccess = taskRows.filter((t: any) => t.status === 'success').length
    health.octpFailed = taskRows.filter((t: any) => t.status === 'failed').length

    health.latestPipelineRun = !pipeRes.error && pipeRes.data?.length ? pipeRes.data[0] : null
    health.latestArchive = !archRes.error && archRes.data?.length ? archRes.data[0] : null

    const feedRows = feedRes.error ? [] : (feedRes.data || [])
    health.feedCount24h = feedRows.length
    health.latestFeedAt = feedRows[0]?.published_at || ''
  } finally {
    health.loading = false
  }
}

async function loadOpsRuns() {
  loadingRuns.value = true
  opsServiceUnavailable.value = ''
  try {
    const data = await fetchOpsRuns(supabase.value, 8)
    opsRuns.value = data.runs || []
    opsErrors.value = data.errors || {}
  } catch (e: any) {
    opsRuns.value = []
    const msg = e?.message || String(e)
    if (e?.status === 404 || msg.includes('Failed to fetch') || msg.includes('gh_token_not_configured')) {
      opsServiceUnavailable.value =
        '尚未在 Vercel 配置 GH_OPS_PAT（或当前为本地 Vite 未启动 /api/admin-ops）。请在 Vercel 项目环境变量中添加 GH_OPS_PAT（可选 SUPABASE_SERVICE_ROLE_KEY 用于审计日志），详见 README.md。'
    } else if (msg.includes('admin_email_mismatch')) {
      opsServiceUnavailable.value =
        '管理员 UUID 已匹配，但 GitHub OAuth 返回的 GoTrue 邮箱与 ADMIN_OPS_ALLOWED_EMAIL 不一致。请在 Vercel 核对 ADMIN_OPS_ALLOWED_EMAIL（或设为 * 仅按 UUID 鉴权）后重新部署。'
    } else {
      opsServiceUnavailable.value = `无法连接 /api/admin-ops：${msg}`
    }
  } finally {
    loadingRuns.value = false
  }
}

async function loadAudits() {
  try {
    auditLogs.value = await listAuditLogs(supabase.value, 30)
  } catch {
    auditLogs.value = []
  }
}

async function loadItems() {
  await Promise.all([loadHealth(), loadOpsRuns(), loadAudits()])
}

async function handleDispatch(card: OpsTaskCard) {
  const inputs = { ...(formState[card.id] || {}) }
  if (card.dangerous) {
    const ok = confirm(
      `确认触发「${card.label}」吗？\n目标：${card.repo} / ${card.workflow}\n参数：${JSON.stringify(inputs)}\n该操作将直接影响线上生产数据或网站发布。`,
    )
    if (!ok) return
  }

  dispatchingId.value = card.id
  try {
    await dispatchOpsTask(supabase.value, card.id, inputs)
    showToast(`已触发 ${card.label}，稍后刷新查看运行状态`)
    window.setTimeout(() => {
      void loadOpsRuns()
      void loadAudits()
    }, 2500)
  } catch (e: any) {
    showToast(`触发失败：${e?.message || String(e)}`)
  } finally {
    dispatchingId.value = null
  }
}

async function handleCancel(run: OpsRunItem) {
  if (!confirm(`确定取消 ${run.repo} 的运行 #${run.id} (${run.workflow_name}) 吗？`)) return
  cancelingId.value = run.id
  try {
    await cancelOpsRun(supabase.value, run.repo, run.id)
    showToast(`已请求取消 #${run.id}`)
    window.setTimeout(() => {
      void loadOpsRuns()
      void loadAudits()
    }, 2000)
  } catch (e: any) {
    showToast(`取消失败：${e?.message || String(e)}`)
  } finally {
    cancelingId.value = null
  }
}

defineExpose({ loadItems })
onMounted(loadItems)
</script>

<template>
  <div class="page active">
    <div class="flex flex-col h-full w-full bg-dark-bg overflow-hidden">
      <!-- Header -->
      <div class="flex items-center justify-between gap-4 px-7 py-5 border-b border-border bg-surface">
        <div>
          <h2 class="text-xl font-extrabold text-text tracking-tight">运维总览与任务触发</h2>
          <p class="text-xs text-text-dim mt-1 font-mono">
            今日健康快照 ({{ health.today }}) · 跨三仓 GitHub Actions 白名单调度与审计
          </p>
        </div>
        <div class="flex items-center gap-2">
          <button class="btn-secondary" @click="showAuditLogs = !showAuditLogs">
            {{ showAuditLogs ? '隐藏审计日志' : `审计日志 (${auditLogs.length})` }}
          </button>
          <button class="btn-secondary" :disabled="health.loading || loadingRuns" @click="loadItems">
            {{ health.loading || loadingRuns ? '刷新中...' : '全部刷新' }}
          </button>
        </div>
      </div>

      <div class="flex-1 overflow-y-auto px-7 py-5">
        <!-- 1. Today's Health Snapshot -->
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 mb-5">
          <div class="content-block cursor-pointer hover:border-accent transition-colors" style="margin-bottom:0" @click="emit('navigate', 'octp-logs')">
            <div class="text-[10px] font-mono uppercase tracking-wider text-text-dim">今日 Octopus 采集</div>
            <div class="flex items-baseline gap-2 mt-2">
              <span class="text-2xl font-extrabold" style="color:var(--green)">{{ health.octpSuccess }}</span>
              <span class="text-xs font-mono text-text-muted">/ {{ health.octpTotal }} 成功</span>
              <span v-if="health.octpFailed" class="card-tag tag-fail ml-auto">{{ health.octpFailed }} 失败</span>
            </div>
            <div class="text-[11px] text-text-dim mt-1.5">点击查看采集运行日志 →</div>
          </div>

          <div class="content-block cursor-pointer hover:border-accent transition-colors" style="margin-bottom:0" @click="emit('navigate', 'runs')">
            <div class="text-[10px] font-mono uppercase tracking-wider text-text-dim">最近日报 Pipeline</div>
            <div v-if="health.latestPipelineRun" class="mt-2">
              <div class="flex items-center gap-2">
                <span :class="['card-tag', health.latestPipelineRun.status === 'success' ? 'tag-done' : health.latestPipelineRun.status === 'failed' ? 'tag-fail' : 'tag-processing']">
                  {{ health.latestPipelineRun.status }}
                </span>
                <span class="card-tag font-mono">{{ health.latestPipelineRun.run_type }}</span>
                <span v-if="health.latestPipelineRun.table_suffix" class="text-[10px] font-mono text-text-dim">{{ health.latestPipelineRun.table_suffix }}</span>
              </div>
              <div class="text-[11px] font-mono text-text-muted mt-1.5">
                输入 {{ health.latestPipelineRun.stats?.handed_off ?? health.latestPipelineRun.stats?.scraped ?? 0 }} · 精排 {{ health.latestPipelineRun.stats?.ranked ?? 0 }} · {{ formatTime(health.latestPipelineRun.started_at) }}
              </div>
            </div>
            <div v-else class="text-xs text-text-dim mt-2">暂无运行记录</div>
          </div>

          <div class="content-block cursor-pointer hover:border-accent transition-colors" style="margin-bottom:0" @click="emit('navigate', 'archives')">
            <div class="text-[10px] font-mono uppercase tracking-wider text-text-dim">最新日报归档</div>
            <div v-if="health.latestArchive" class="mt-2">
              <div class="flex items-baseline gap-2">
                <span class="text-lg font-extrabold font-mono text-text">{{ health.latestArchive.snapshot_date }}</span>
                <span class="card-tag tag-done font-mono">{{ health.latestArchive.item_count }} 条</span>
              </div>
              <div class="text-[11px] font-mono text-text-muted mt-1.5">
                AHA {{ health.latestArchive.aha_score ?? '-' }} · 点击核验全部归档 →
              </div>
            </div>
            <div v-else class="text-xs text-text-dim mt-2">暂无归档记录</div>
          </div>

          <div class="content-block cursor-pointer hover:border-accent transition-colors" style="margin-bottom:0" @click="emit('navigate', 'feed-posts')">
            <div class="text-[10px] font-mono uppercase tracking-wider text-text-dim">近 24h 动态流</div>
            <div class="flex items-baseline gap-2 mt-2">
              <span class="text-2xl font-extrabold" style="color:var(--blue)">{{ health.feedCount24h }}</span>
              <span class="text-xs font-mono text-text-muted">条已发布动态</span>
            </div>
            <div class="text-[11px] font-mono text-text-dim mt-1.5">
              最新 {{ formatTime(health.latestFeedAt) }} · 查看双语流 →
            </div>
          </div>
        </div>

        <!-- Edge Function setup notice when not deployed yet -->
        <div v-if="opsServiceUnavailable" class="content-block" style="border-color: rgba(245,166,35,0.4);">
          <div class="text-xs font-bold" style="color:var(--orange)">运维代理函数待部署</div>
          <p class="text-xs text-text-muted mt-1 leading-relaxed">{{ opsServiceUnavailable }}</p>
        </div>

        <!-- 2. One-click Dispatch Console -->
        <div class="content-block">
          <div class="flex items-center justify-between gap-4 mb-4 flex-wrap">
            <div class="block-label" style="margin-bottom:0">一键任务触发 (通过 admin-ops 安全代理)</div>
            <div class="flex gap-1 bg-bg p-1 rounded-lg border border-border">
              <button
                type="button"
                class="px-3 py-1 rounded-md text-xs font-semibold cursor-pointer"
                :style="activeTaskGroup === 'octopus' ? 'background:var(--accent-glow); color:var(--accent-bright);' : 'color:var(--text-muted);'"
                @click="activeTaskGroup = 'octopus'"
              >
                Octopus 采集
              </button>
              <button
                type="button"
                class="px-3 py-1 rounded-md text-xs font-semibold cursor-pointer"
                :style="activeTaskGroup === 'sync' ? 'background:var(--accent-glow); color:var(--accent-bright);' : 'color:var(--text-muted);'"
                @click="activeTaskGroup = 'sync'"
              >
                AhaIndexSync 日报
              </button>
              <button
                type="button"
                class="px-3 py-1 rounded-md text-xs font-semibold cursor-pointer"
                :style="activeTaskGroup === 'site' ? 'background:var(--accent-glow); color:var(--accent-bright);' : 'color:var(--text-muted);'"
                @click="activeTaskGroup = 'site'"
              >
                AhaIndex2 官网
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
            <div
              v-for="card in visibleTasks"
              :key="card.id"
              class="bg-bg border border-border rounded-xl p-4 flex flex-col justify-between gap-3"
              :style="card.dangerous ? 'border-color: rgba(232,88,88,0.3);' : ''"
            >
              <div>
                <div class="flex items-center justify-between gap-2">
                  <span class="text-sm font-bold text-text">{{ card.label }}</span>
                  <span v-if="card.dangerous" class="card-tag tag-fail">生产写操作</span>
                </div>
                <div class="text-[10px] font-mono text-text-dim mt-0.5">{{ card.repo }} · {{ card.workflow }}</div>
                <p class="text-xs text-text-muted mt-2 leading-relaxed">{{ card.description }}</p>

                <div v-if="card.fields.length" class="flex flex-col gap-2.5 mt-3 pt-3 border-t border-border">
                  <div v-for="field in card.fields" :key="field.key" class="flex flex-col gap-1">
                    <template v-if="field.type === 'boolean'">
                      <div class="flex items-center justify-between">
                        <span class="text-xs text-text-muted">{{ field.label }}</span>
                        <ToggleSwitch v-model="formState[card.id][field.key]" />
                      </div>
                    </template>
                    <template v-else-if="field.type === 'select'">
                      <label class="text-[11px] text-text-dim">{{ field.label }}</label>
                      <select v-model="formState[card.id][field.key]" class="form-select text-xs" style="padding:5px 8px;">
                        <option v-for="opt in field.options" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                      </select>
                    </template>
                    <template v-else>
                      <label class="text-[11px] text-text-dim">{{ field.label }}</label>
                      <input
                        v-model="formState[card.id][field.key]"
                        :type="field.type"
                        :placeholder="field.placeholder"
                        class="form-input text-xs font-mono"
                        style="padding:5px 8px;"
                      >
                    </template>
                  </div>
                </div>
              </div>

              <button
                type="button"
                :class="card.dangerous ? 'btn-danger' : 'btn-primary'"
                style="width:100%; justify-content:center;"
                :disabled="dispatchingId === card.id"
                @click="handleDispatch(card)"
              >
                {{ dispatchingId === card.id ? '触发中...' : `触发 ${card.workflow}` }}
              </button>
            </div>
          </div>
        </div>

        <!-- 3. Audit Logs (collapsible) -->
        <div v-if="showAuditLogs" class="content-block">
          <div class="block-label">运维操作审计日志 (admin_audit_logs)</div>
          <div v-if="auditLogs.length === 0" class="text-xs text-text-dim py-4">暂无审计记录</div>
          <div v-else class="overflow-x-auto">
            <table class="w-full text-xs" style="border-collapse:separate; border-spacing:0 4px;">
              <thead>
                <tr class="text-left text-text-dim text-[10px] uppercase tracking-wider font-mono">
                  <th class="px-3 pb-1">时间</th>
                  <th class="px-3 pb-1">动作</th>
                  <th class="px-3 pb-1">目标</th>
                  <th class="px-3 pb-1">状态</th>
                  <th class="px-3 pb-1">参数 / 结果</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in auditLogs" :key="row.id" class="bg-surface2">
                  <td class="px-3 py-2 font-mono text-text-dim whitespace-nowrap">{{ formatTime(row.created_at) }}</td>
                  <td class="px-3 py-2 font-mono font-semibold text-text">{{ row.action }}</td>
                  <td class="px-3 py-2 font-mono text-text-muted">{{ row.target_repo }} <span v-if="row.target_workflow">/ {{ row.target_workflow }}</span></td>
                  <td class="px-3 py-2"><span :class="['card-tag', row.status === 'ok' ? 'tag-done' : 'tag-fail']">{{ row.status }}</span></td>
                  <td class="px-3 py-2 font-mono text-[11px] text-text-muted max-w-[360px] truncate" :title="`${JSON.stringify(row.payload)} | ${row.response_summary || ''}`">
                    {{ JSON.stringify(row.payload) }} <span v-if="row.response_summary">· {{ row.response_summary }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- 4. Live 3-Repo GitHub Actions Runs -->
        <div class="content-block">
          <div class="flex items-center justify-between gap-4 mb-3 flex-wrap">
            <div class="block-label" style="margin-bottom:0">三仓 GitHub Actions 最近运行 ({{ filteredRuns.length }})</div>
            <div class="flex items-center gap-2 flex-wrap">
              <div class="flex gap-1 bg-bg p-1 rounded-lg border border-border text-xs">
                <button
                  v-for="r in ['all', 'dooocs/octopus', 'dooocs/ahaIndexSync', 'dooocs/ahaIndex2']"
                  :key="r"
                  type="button"
                  class="px-2.5 py-1 rounded-md font-mono cursor-pointer"
                  :style="activeRepoFilter === r ? 'background:var(--accent-glow); color:var(--accent-bright);' : 'color:var(--text-muted);'"
                  @click="activeRepoFilter = r"
                >
                  {{ r === 'all' ? '全部' : r.split('/')[1] }}
                </button>
              </div>
              <button class="btn-secondary" style="padding:5px 10px; font-size:12px;" :disabled="loadingRuns" @click="loadOpsRuns">
                {{ loadingRuns ? '同步中...' : '刷新状态' }}
              </button>
            </div>
          </div>

          <div v-if="Object.keys(opsErrors).length" class="mb-3 text-xs font-mono text-red">
            <div v-for="(err, repo) in opsErrors" :key="repo">{{ repo }}: {{ err }}</div>
          </div>

          <div v-if="loadingRuns && opsRuns.length === 0" class="text-center py-8 text-xs text-text-muted">加载三仓运行状态中...</div>
          <div v-else-if="filteredRuns.length === 0" class="text-center py-8 text-xs text-text-dim">暂无可展示的 Actions 运行记录</div>
          <div v-else class="overflow-x-auto">
            <table class="w-full text-xs" style="border-collapse:separate; border-spacing:0 4px;">
              <thead>
                <tr class="text-left text-text-dim text-[10px] uppercase tracking-wider font-mono">
                  <th class="px-3 pb-1">仓库</th>
                  <th class="px-3 pb-1">Workflow</th>
                  <th class="px-3 pb-1">状态</th>
                  <th class="px-3 pb-1">触发</th>
                  <th class="px-3 pb-1">分支 / SHA</th>
                  <th class="px-3 pb-1">开始时间</th>
                  <th class="px-3 pb-1">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="run in filteredRuns" :key="`${run.repo}-${run.id}`" class="bg-surface2">
                  <td class="px-3 py-2 font-mono text-text-muted">{{ run.repo.split('/')[1] }}</td>
                  <td class="px-3 py-2 font-semibold text-text">{{ run.workflow_name }}</td>
                  <td class="px-3 py-2"><span :class="['card-tag', runBadgeClass(run)]">{{ runStatusText(run) }}</span></td>
                  <td class="px-3 py-2 font-mono text-text-dim">{{ run.event }}</td>
                  <td class="px-3 py-2 font-mono text-text-muted">{{ run.head_branch }} <span class="text-text-dim">{{ run.head_sha }}</span></td>
                  <td class="px-3 py-2 font-mono text-text-dim whitespace-nowrap">{{ formatTime(run.created_at) }}</td>
                  <td class="px-3 py-2 whitespace-nowrap">
                    <div class="flex items-center gap-2">
                      <a
                        :href="run.html_url"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="btn-secondary"
                        style="padding:3px 9px; font-size:11px; text-decoration:none;"
                      >
                        日志 ↗
                      </a>
                      <button
                        v-if="run.status !== 'completed'"
                        type="button"
                        class="btn-danger"
                        style="padding:3px 9px; font-size:11px;"
                        :disabled="cancelingId === run.id"
                        @click="handleCancel(run)"
                      >
                        {{ cancelingId === run.id ? '取消中...' : '取消' }}
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
