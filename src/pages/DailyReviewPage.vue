<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useSupabase } from '@/composables/useSupabase'
import { dispatchOpsTask } from '@/composables/useAdminOps'

const labels = {
  OFFLINE_CANDIDATE: '零点击候选',
  NO_RECORD: '未查到记录',
  PROTECTED: '保护期',
  KEEP: '阅读保护',
  DATA_ABNORMAL: '待核实',
  MANUAL_KEEP: '人工保留',
}
type Tag = keyof typeof labels
type Row = {
  id: string
  title: string
  dates: string[]
  first_public: string | null
  last_click: string | null
  ga4_views: number
  ga4_engaged: boolean
  site_clicks: number
  original_clicks: number
  clicks: number
  impressions: number
  decision: Tag
}
type Choice = {
  ids: string[]
  empty: string[]
  blocked: boolean
  limits: string[]
  dates: Record<string, [number, number]>
}
type Batch = {
  id: string
  state: string
  created: string
  ids: string[]
  operation: string
  empty_days: string[]
}
type Review = {
  id: string
  start: string
  end: string
  run_day: string
  counts: Partial<Record<Tag, number>>
  items: Row[]
  errors: string[]
  missing: string[]
  choices: { standard: Choice; inclusive: Choice }
  comparisons: { day: string; end: string; shared: number; differences: number }[]
}
type Report = {
  failure?: string
  state: string | null
  review: Review | null
  history: Batch[]
  offline: Record<string, string>
}
const states: Record<string, string> = {
  ready: '校验通过',
  warming: '等待三天数据',
  blocked: '已拦截',
  collecting: '采集中或未完成',
  applied: '已完成',
  deploying: '发布中',
  approved: '待发布',
  cancelled: '已取消',
  failed: '失败',
}
const { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } = useSupabase()
const report = ref<Report>()
const review = computed(() => report.value?.review)
const inclusive = ref(false)
const choice = computed(() => (inclusive.value ? 'inclusive' : 'standard'))
const plan = computed(() => review.value?.choices[choice.value])
const pending = computed(() => report.value?.history.find((b) => ['approved', 'deploying'].includes(b.state)))
const busy = ref(false),
  error = ref(''),
  note = ref(''),
  keyword = ref(''),
  tag = ref(''),
  page = ref(1)
const tab = ref('文章明细')
const rows = computed(() =>
  (review.value?.items ?? [])
    .filter(
      (r) =>
        (!tag.value || tag.value === r.decision) &&
        [r.title, r.id, ...r.dates].join(' ').toLowerCase().includes(keyword.value.trim().toLowerCase()),
    )
    .sort((a, b) => b.impressions - a.impressions),
)
const pageCount = computed(() => Math.max(1, Math.ceil(rows.value.length / 30)))
const offline = computed(() =>
  Object.entries(report.value?.offline ?? {}).filter(([id]) => id.includes(keyword.value.trim())),
)
watch([keyword, tag, tab], () => (page.value = 1))

async function api(op: string, payload: Record<string, string> = {}) {
  const token = (await supabase.value.auth.getSession()).data.session?.access_token
  if (!token) throw Error('请重新登录')
  const res = await fetch(SUPABASE_URL + '/functions/v1/meet-api/daily-review', {
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(35000),
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: 'Bearer ' + token,
      'x-community-authorization': 'Bearer ' + token,
    },
    body: JSON.stringify({ op, payload }),
  })
  if (!res.ok)
    throw Error(
      res.status === 409
        ? '批次过期或不可操作，请刷新核对。'
        : '无法读取清理服务，请检查站主权限和服务配置。',
    )
  return res.json()
}
async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  note.value = ''
  try {
    await task()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '请求未完成'
  } finally {
    busy.value = false
  }
}
async function refresh() {
  report.value = await api('report')
  inclusive.value = false
  page.value = 1
}
function request(op: string, text: string, payload: Record<string, string>) {
  if (!window.confirm(text)) return
  run(async () => {
    await api(op, payload)
    await refresh()
    tab.value = '批次与恢复'
    note.value = op === 'cancel' ? '已取消。' : '清单已确认。点击「发布此批」后才会变更正式站。'
  })
}
function dispatch(batch?: string) {
  if (
    !window.confirm(
      batch ? '将按已确认清单更新正式站，是否继续？' : '重新采集会使未发布的下线审批失效，是否继续？',
    )
  )
    return
  run(async () => {
    await dispatchOpsTask(
      supabase.value,
      batch ? 'site.daily_release' : 'sync.daily_review',
      batch ? { batch } : {},
    )
    note.value = '任务已提交。可在工作流记录查看进度，完成后刷新。'
  })
}
function download() {
  const quote = (v: unknown) =>
    '"' +
    String(v ?? '')
      .replace(/^[=+@\-\t\r]/, "'$&")
      .replaceAll('"', '""') +
    '"'
  const lines = [
    ['文章 ID', '标题', '涉及日期', '搜索曝光', '搜索点击', '最近搜索点击', 'GA4 详情页浏览', 'GA4 互动会话', '站内打开', '原文点击', '判断'],
    ...rows.value.map((r) => [
      r.id,
      r.title,
      r.dates.join(' '),
      r.impressions,
      r.clicks,
      r.last_click,
      r.ga4_views,
      r.ga4_engaged ? '有' : '无',
      r.site_clicks,
      r.original_clicks,
      labels[r.decision],
    ]),
  ]
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob(['\uFEFF' + lines.map((row) => row.map(quote).join(',')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
  )
  a.download = 'daily-review-' + review.value?.run_day + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
onMounted(() => run(refresh))
</script>

<template>
  <section class="review">
    <header>
      <div>
        <h1>日报清理</h1>
        <p>正式站 · 近 90 天 · 新文章保护 28 天</p>
      </div>
      <div class="actions">
        <button :disabled="busy" @click="run(refresh)">刷新</button>
        <button v-if="report" :disabled="busy || !!pending" @click="dispatch()">重新采集</button>
      </div>
    </header>
    <p v-if="error" class="warning" role="alert">{{ error }}</p>
    <p v-if="note || busy" role="status">{{ busy ? '处理中…' : note }}</p>
    <template v-if="report">
      <div class="line">
        <b :class="{ good: report.state === 'ready' }">{{ states[report.state || ''] || '尚无快照' }}</b>
        <span v-if="review"
          >{{ review.start }} 至 {{ review.end }} · 太平洋时间 · {{ review.run_day }} 采集</span
        >
        <span v-else-if="report.failure">本次采集失败（{{ report.failure }}），请核对工作流记录。</span>
        <span v-else>尚无可执行的清理报告，网站保持原状。</span>
      </div>
      <template v-if="review && plan">
        <p>文章详情页在 GA4 中浏览满 10 次，或有互动会话、Google 搜索点击、站内打开、原文点击，任一项满足即保留。</p>
        <div class="metrics">
          <div>
            <span>去重文章</span><strong>{{ review.items.length }}</strong>
          </div>
          <div>
            <span>保护期内</span><strong>{{ review.counts.PROTECTED || 0 }}</strong>
          </div>
          <div>
            <span>未查到记录</span><strong>{{ review.counts.NO_RECORD || 0 }}</strong>
          </div>
          <div>
            <span>拟下线文章</span><strong>{{ plan.ids.length }}</strong>
          </div>
          <div>
            <span>预计隐藏日报</span><strong>{{ plan.empty.length }}</strong>
          </div>
        </div>
        <div class="line">
          <span v-for="refItem in review.comparisons" :key="refItem.day"
            >{{ refItem.day }} 对照 · {{ refItem.shared }} 天重叠 · {{ refItem.differences }} 项异常</span
          >
        </div>
        <p class="warning" v-if="review.missing.length">缺少对照快照 {{ review.missing.join('、') }}</p>
        <details v-if="review.errors.length">
          <summary>查看拦截原因</summary>
          <p v-for="item in review.errors" :key="item">{{ item }}</p>
        </details>
        <div class="line">
          <label
            ><input type="checkbox" v-model="inclusive" :disabled="busy || !!pending" /> 将复查仍无记录的
            {{ review.counts.NO_RECORD || 0 }} 篇一并纳入</label
          >
          <strong v-if="plan.blocked" class="warning">禁止清空全部文章或日报</strong>
          <span v-if="plan.limits.length" class="warning"
            >超出建议比例 {{ plan.limits.join(' · ') }}，需人工核对</span
          >
        </div>
        <div class="line">
          <span>筛选仅影响列表和导出。确认操作针对完整清单。</span>
          <button
            class="primary"
            :disabled="busy || !!pending || report.state !== 'ready' || plan.blocked || !plan.ids.length"
            @click="
              request(
                'approve',
                '确认全部 ' +
                  plan.ids.length +
                  ' 篇下线候选，隐藏 ' +
                  plan.empty.length +
                  ' 期日报？' +
                  (inclusive ? '包含未查到记录的文章。' : ''),
                { review: review.id, choice },
              )
            "
          >
            确认 {{ plan.ids.length }} 篇清单
          </button>
        </div>
      </template>
      <nav class="view-tabs">
        <button
          v-for="t in ['文章明细', '受影响日报', '批次与恢复']"
          :key="t"
          :aria-pressed="tab === t"
          @click="tab = t"
        >
          {{ t }}
        </button>
      </nav>
      <template v-if="tab === '文章明细' && review">
        <div class="line">
          <input v-model="keyword" type="search" placeholder="标题、日期或文章 ID" aria-label="搜索文章" />
          <select v-model="tag" aria-label="筛选判断">
            <option value="">全部判断</option>
            <option v-for="(name, key) in labels" :key="key" :value="key">
              {{ name }} · {{ review.counts[key] || 0 }}
            </option>
          </select>
          <button @click="download">导出 {{ rows.length }} 篇</button>
        </div>
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>文章 / 所属日报</th>
                <th>搜索曝光</th>
                <th>搜索点击</th>
                <th>最近搜索点击</th>
                <th>GA4 浏览 / 互动</th>
                <th>站内打开 / 原文点击</th>
                <th>判断</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in rows.slice((page - 1) * 30, page * 30)" :key="r.id">
                <td>
                  <a
                    :href="'https://www.amazingindex.com/article/' + encodeURIComponent(r.id)"
                    target="_blank"
                    rel="noopener"
                    >{{ r.title || r.id }}</a
                  >
                  <small
                    >{{ r.dates.join(' · ') || '无可见卡片' }} · 首次确认
                    {{ r.first_public || '待核实' }}</small
                  >
                </td>
                <td>{{ r.decision === 'NO_RECORD' ? '—' : r.impressions }}</td>
                <td>{{ r.decision === 'NO_RECORD' ? '—' : r.clicks }}</td>
                <td>{{ r.last_click || '—' }}</td>
                <td>{{ r.ga4_views }} / {{ r.ga4_engaged ? '有' : '无' }}</td>
                <td>{{ r.site_clicks }} / {{ r.original_clicks }}</td>
                <td>{{ labels[r.decision] }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="line">
          <button :disabled="page <= 1" @click="page--">上一页</button>{{ page }} / {{ pageCount
          }}<button :disabled="page >= pageCount" @click="page++">下一页</button>
        </div>
      </template>
      <template v-if="tab === '受影响日报' && plan">
        <p v-if="!Object.keys(plan.dates).length">没有受影响的日报。</p>
        <div v-for="(pair, date) in plan.dates" :key="date" class="entry">
          <a :href="'https://www.amazingindex.com/daily/' + date" target="_blank" rel="noopener">{{
            date
          }}</a>
          <span>{{ pair[0] }} → {{ pair[1] }} 篇</span><b>{{ pair[1] ? '保留' : '隐藏' }}</b>
        </div>
      </template>
      <template v-if="tab === '批次与恢复'">
        <p v-if="!report.history.length">暂无发布批次。</p>
        <div v-for="b in report.history" :key="b.id" class="entry">
          <div>
            {{ b.operation === 'offline' ? '下线' : '恢复' }} {{ b.ids.length }} 篇 · {{ states[b.state]
            }}<small>{{ new Date(b.created).toLocaleString() }} · {{ b.id }}</small>
          </div>
          <div v-if="b.state === 'approved'" class="actions">
            <button :disabled="busy" @click="request('cancel', '取消待发布清单？', { batch: b.id })">
              取消
            </button>
            <button :disabled="busy" class="primary" @click="dispatch(b.id)">发布此批</button>
          </div>
          <button
            v-else-if="
              b.operation === 'offline' &&
              b.state === 'applied' &&
              Object.values(report.offline).includes(b.id)
            "
            :disabled="busy || !!pending"
            @click="request('restore', '恢复此批中仍下线的所有文章并标记人工保留？', { batch: b.id })"
          >
            整批恢复
          </button>
        </div>
        <div class="line">
          <input
            type="search"
            v-model="keyword"
            aria-label="查找已下线文章"
            placeholder="按已下线文章 ID 搜索"
          />共 {{ offline.length }} 篇，显示前 50 篇
        </div>
        <div v-for="[pid, batch] in offline.slice(0, 50)" :key="pid" class="entry">
          <span>{{ pid }}</span>
          <button
            :disabled="busy || !!pending"
            @click="request('restore', '恢复 ' + pid + ' 并标记人工保留？', { batch, pid })"
          >
            恢复文章
          </button>
        </div>
      </template>
    </template>
  </section>
</template>

<style scoped>
.review {
  height: 100%;
  overflow: auto;
  padding: 18px 22px;
  color: var(--text);
  font-size: 13px;
}
header,
.line,
.entry,
.actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 14px;
}
header,
.entry {
  justify-content: space-between;
}
.line,
p,
details {
  margin: 12px 0;
  color: var(--text-dim);
}
h1 {
  font-size: 21px;
  font-weight: 650;
}
header p {
  margin: 3px 0;
}
small {
  display: block;
  color: var(--text-dim);
  margin-top: 3px;
}
.metrics {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  border-block: 1px solid var(--border);
  padding: 12px 0;
  gap: 10px;
}
.metrics span {
  color: var(--text-dim);
  font-size: 12px;
}
.metrics strong {
  display: block;
  font: 24px var(--mono);
  margin-top: 4px;
}
.good {
  color: var(--green);
}
.warning {
  color: var(--orange);
  background: var(--orange-glow);
  padding: 5px 8px;
  border-radius: 5px;
}
button,
select,
input[type='search'] {
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 6px 10px;
  font: inherit;
  background: white;
}
button,
summary {
  cursor: pointer;
}
.primary {
  color: white;
  background: var(--accent);
  border-color: var(--accent);
  margin-left: auto;
}
button:disabled {
  opacity: 0.45;
  cursor: default;
}
.scroll {
  overflow: auto;
}
.entry {
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
  overflow-wrap: anywhere;
}
table {
  width: 100%;
  border-collapse: collapse;
}
td,
th {
  padding: 8px;
  border-bottom: 1px solid var(--border);
  text-align: right;
  white-space: nowrap;
}
td:first-child,
th:first-child {
  white-space: normal;
  min-width: 200px;
  text-align: left;
}
th {
  background: var(--surface);
  color: var(--text-muted);
}
a:hover {
  color: var(--accent);
  text-decoration: underline;
}
.view-tabs {
  margin-top: 16px;
}
@media (max-width: 700px) {
  .review {
    padding: 12px;
  }
  .metrics {
    grid-template-columns: repeat(3, 1fr);
  }
  .primary {
    margin-left: 0;
  }
  .view-tabs button {
    padding: 6px;
  }
}
</style>
