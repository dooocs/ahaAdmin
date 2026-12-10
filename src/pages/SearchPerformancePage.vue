<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useSupabase } from '@/composables/useSupabase'
import ReadNotice from '@/components/ReadNotice.vue'

type Grade = 'good' | 'observe' | 'weak'
type Period = 'yesterday' | '28d'
interface SearchRow {
  page_url: string
  title: string | null
  impressions: number
  clicks: number
  position: number
  signal: Grade
  verdict_28d: Grade
  observed_days: number | null
  clicked_days: number | null
}
interface Report {
  start_date: string
  end_date: string
  day_state: 'pending' | 'partial' | 'final'
  final_days: number
  totals: { pages: number; impressions: number | null; clicks: number | null; position: number | null }
  matched: number
  page_size: number
  rows: SearchRow[]
}

const { supabase } = useSupabase()
const period = ref<Period>('yesterday')
const filter = ref<Grade | 'all'>('all')
const page = ref(1)
const reload = ref(0)
const report = ref<Report | null>(null)
const loading = ref(true)
const error = ref('')
const grades: Record<Grade, string> = { good: '值得强化', observe: '继续观察', weak: '待优化' }
const states = { pending: '等待数据', partial: '初步数据', final: '已定稿' }
const whole = new Intl.NumberFormat('zh-CN')
const percentage = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 })
function count(value: number | null) { return value === null ? '—' : whole.format(value) }
function ctr(clicks: number | null, impressions: number | null) {
  return clicks === null || !impressions ? '—' : percentage.format(clicks / impressions)
}
function pageLink(raw: string) {
  try {
    const url = new URL(raw)
    const onsite = url.hostname === 'amazingindex.com' || url.hostname.endsWith('.amazingindex.com')
    if (onsite && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) {
      const path = url.pathname + url.search + url.hash
      const label = ['www.amazingindex.com','amazingindex.com'].includes(url.hostname) ? path : url.host + path
      return { href: url.href, label }
    }
  } catch { /* Render unrecognised URLs as text. */ }
  return { href: undefined, label: raw }
}

const rows = computed(() => report.value?.rows.map(row => ({ ...row, link: pageLink(row.page_url) })) ?? [])
const lastPage = computed(() => report.value ? Math.max(1, Math.ceil(report.value.matched / report.value.page_size)) : 1)
const emptyMessage = computed(() => {
  if (report.value?.totals.pages) return '当前判断条件下没有页面。'
  if (period.value === '28d') return '近 28 天尚无已定稿的页面数据。'
  return '昨日尚无页面明细，数据同步后会显示在这里。'
})
function selectPeriod(next: Period) {
  period.value = next
  page.value = 1
}
function selectFilter(event: Event) {
  filter.value = (event.target as HTMLSelectElement).value as typeof filter.value
  page.value = 1
}

watch([period, filter, page, reload], async ([selectedPeriod, grade, requestedPage], _, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  loading.value = true
  error.value = ''
  report.value = null
  try {
    const { data, error: failure } = await supabase.value.rpc('gsc_owner_page_report', {
      p_period: selectedPeriod, p_filter: grade, p_page: requestedPage,
    }).abortSignal(controller.signal)
    if (controller.signal.aborted) return
    if (failure) throw failure
    const result = data as Report
    if (requestedPage > 1 && requestedPage > Math.ceil(result.matched / result.page_size)) {
      page.value = Math.max(1, Math.ceil(result.matched / result.page_size))
      return
    }
    report.value = result
  } catch (failure) {
    if (controller.signal.aborted) return
    const code = (failure as { code?: string })?.code
    if (code === 'PGRST202' || code === '42883') error.value = '后台尚未接入搜索报告，请先应用 ahaIndexSync 的搜索表现数据库迁移。'
    else if (code === '42501') error.value = '当前账号没有搜索报告的读取权限。'
    else error.value = '暂时无法读取 Google 搜索报告，请稍后重试。'
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}, { immediate: true })
</script>

<template>
  <section class="page active search-report">
    <div class="board-content">
      <header class="page-intro">
        <h1>Google 搜索表现</h1>
        <p>amazingindex.com · 按有搜索记录的页面汇总</p>
      </header>
      <div class="board-controls">
        <div class="view-tabs" role="group" aria-label="统计周期">
          <button type="button" :aria-pressed="period === 'yesterday'" @click="selectPeriod('yesterday')">昨日</button>
          <button type="button" :aria-pressed="period === '28d'" @click="selectPeriod('28d')">近 28 天</button>
        </div>
        <button type="button" class="text-action" :disabled="loading" @click="reload++">刷新</button>
      </div>
      <p v-if="loading" role="status" class="board-note">正在读取搜索表现…</p>
      <ReadNotice v-else-if="error" :title="error" @retry="reload++" />
      <template v-else-if="report">
        <div class="freshness" role="status">
          <span>{{ period === 'yesterday' ? report.end_date : report.start_date + ' 至 ' + report.end_date }}（太平洋时间）</span>
          <strong>{{ period === 'yesterday' ? states[report.day_state] : '已定稿 ' + report.final_days + ' / 28 天' }}</strong>
        </div>
        <dl class="metrics">
          <div><dt>搜索曝光</dt><dd>{{ count(report.totals.impressions) }}</dd></div>
          <div><dt>搜索点击</dt><dd>{{ count(report.totals.clicks) }}</dd></div>
          <div><dt>点击率</dt><dd>{{ ctr(report.totals.clicks, report.totals.impressions) }}</dd></div>
          <div><dt>平均排名</dt><dd>{{ report.totals.position?.toFixed(1) ?? '—' }}</dd></div>
        </dl>
        <div class="list-head">
          <h2>页面明细 <small v-if="report.totals.pages">{{ count(report.matched) }} 个页面</small></h2>
          <div class="grade-filter">
            <label for="search-grade">判断</label>
            <select id="search-grade" :value="filter" @change="selectFilter">
              <option value="all">全部</option>
              <option v-for="(label, value) in grades" :key="value" :value="value">{{ label }}</option>
            </select>
          </div>
        </div>
        <p v-if="!rows.length" class="empty">{{ emptyMessage }}</p>
        <div v-else class="scroll-table">
          <table>
            <thead><tr>
              <th scope="col">页面</th><th scope="col">曝光</th><th scope="col">点击</th>
              <th scope="col">点击率</th><th scope="col">平均排名</th>
              <th scope="col">{{ period === 'yesterday' ? '昨日初判' : '有曝光天数' }}</th>
              <th v-if="period === '28d'" scope="col">有点击天数</th><th scope="col">28 天结论</th>
            </tr></thead>
            <tbody><tr v-for="row in rows" :key="row.page_url">
              <td :title="row.page_url">
                <a v-if="row.link.href" :href="row.link.href" target="_blank" rel="noopener noreferrer">{{ row.title || row.link.label }}</a>
                <span v-else>{{ row.title || row.link.label }}</span>
                <small v-if="row.title">{{ row.link.label }}</small>
              </td>
              <td>{{ count(row.impressions) }}</td><td>{{ count(row.clicks) }}</td>
              <td>{{ ctr(row.clicks, row.impressions) }}</td><td>{{ row.position.toFixed(1) }}</td>
              <td v-if="period === 'yesterday'"><span class="grade" :data-grade="row.signal">{{ grades[row.signal] }}</span></td>
              <template v-else><td>{{ count(row.observed_days) }}</td><td>{{ count(row.clicked_days) }}</td></template>
              <td><span class="grade" :data-grade="row.verdict_28d">{{ grades[row.verdict_28d] }}</span></td>
            </tr></tbody>
          </table>
        </div>
        <nav v-if="lastPage > 1" class="pager" aria-label="页面明细分页">
          <button type="button" :disabled="page <= 1" @click="page--">上一页</button>
          <span>{{ page }} / {{ lastPage }}</span>
          <button type="button" :disabled="page >= lastPage" @click="page++">下一页</button>
        </nav>
      </template>
    </div>
  </section>
</template>

<style scoped>
.search-report { display: block; overflow: auto; min-width: 0; }
.page-intro p, .freshness, .list-head small, .pager { font-size: 12px; color: var(--text-dim); }
.page-intro p { margin-top: 4px; }
.freshness, .list-head, .pager { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 14px; }
.freshness strong { font-weight: 550; color: var(--text-muted); }
.metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin: 12px 0 22px; border-block: 1px solid var(--border); }
.metrics div { padding: 12px 8px; }
.metrics dt { color: var(--text-dim); font-size: 12px; }
.metrics dd { margin-top: 3px; font: 500 clamp(18px, 2.4vw, 30px)/1.25 var(--sans); font-variant-numeric: tabular-nums; }
.list-head { justify-content: space-between; margin-bottom: 8px; }
.list-head h2 { font-size: 16px; font-weight: 600; }
.grade-filter { display: flex; align-items: center; gap: 6px; }
.list-head small { margin-left: 5px; font-weight: 400; }
.list-head label, .pager { font-size: 12px; }
select, .pager button { border: 1px solid var(--border-bright); border-radius: 5px; padding: 3px 7px; background: var(--surface2); }
table { width: 100%; font-size: 12px; border-collapse: collapse; }
th, td { padding: 8px; white-space: nowrap; text-align: right; font-variant-numeric: tabular-nums; }
th { background: var(--surface); font-weight: 500; color: var(--text-dim); }
td { border-bottom: 1px solid var(--border); }
th:first-child, td:first-child { text-align: left; }
td:first-child { min-width: 160px; max-width: 380px; white-space: normal; overflow-wrap: anywhere; }
td small { display: block; margin-top: 2px; color: var(--text-dim); }
td a { color: var(--accent-bright); }
td a:hover { text-decoration: underline; }
.grade { display: inline-block; padding: 2px 6px; border-radius: 4px; color: var(--text-muted); background: var(--inset); }
.grade[data-grade=good] { background: var(--green-glow); color: var(--green); }
.grade[data-grade=weak] { background: var(--orange-glow); color: var(--orange); }
.pager { justify-content: flex-end; margin-top: 12px; }
button:disabled { opacity: .5; }
@media (max-width: 680px) {
  .metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .metrics div { padding: 6px 4px; }
}
</style>
