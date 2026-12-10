<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BrandMark from '../components/BrandMark.vue'
import { useSupabase } from '../composables/useSupabase'

defineEmits<{ manage: [tab: string] }>()
const { isLoggedIn, authUser, authBusy, authLoading, authError, loginWithGithub, logout } = useSupabase()
const businesses = [
  { id: 'daily', label: 'AI 日报', keys: ['daily-collect','daily-process','daily-build'] },
  { id: 'feed', label: 'X 动态', keys: ['feed-process','feed-process','feed-build'] },
  { id: 'fitness', label: '运动图文', keys: ['fitness-process','fitness-process','feed-build'] },
]
const stages = ['采集','加工','构建','上线核验']
const tasks: Record<string, string> = {
  'daily-collect': '日报素材采集', 'daily-process': '日报加工', 'daily-build': '主站构建',
  'feed-process': 'X 动态采集与翻译', 'fitness-process': '运动图文采集与整理', 'feed-build': '动态页共享构建',
}
const labels: Record<string, string> = {
  none: '无运行', unavailable: '暂不可用', success: '成功', failure: '失败', cancelled: '已取消',
  skipped: '跳过', timed_out: '超时', neutral: '已结束', other: '已结束', running: '运行中', queued: '排队中',
  visible: '已展示', missing: '未见内容', historical: '无历史快照',
}
type Business = typeof businesses[number]
type Run = { status: string; time: string | null }
type Edition = { date: string; count: number; title: string; source: string }
type Post = { author: string; published: string; title: string; business: string }
interface Board { date: string; archives: Edition[] | null; feed: Post[] | null; statuses: Record<string, Run> }
const dayAt = (t: number) => new Date(t + 8 * 3600_000).toISOString().slice(0, 10)
const days = Array.from({ length: 7 }, (_, index) => dayAt(Date.now() - index * 86400_000))
const date = ref(days[0])
const business = ref('all')
const axis = ref('business')
const page = ref('overview')
const board = ref<Board | null>(null)
const loading = ref(true)
const error = ref(false)
const refresh = ref(0)
const selected = ref<{ line: Business; stage: number } | null>(null)
const pages = [{ id: 'overview', label: '运行总览' }, { id: 'runs', label: '工作流记录' }, { id: 'published', label: '已发布内容' }]
const management = [
  ['ops-center','运维与触发'],['octp-configs','采集源配置'],['processed','日报加工'],['prompts','日报配置'],['feed-posts','动态内容'],
]
const lines = computed(() => businesses.filter(b => business.value === 'all' || b.id === business.value))
const latest = computed(() => date.value === days[0])
watch([date,refresh], async (_, __, cleanup) => {
  const controller = new AbortController()
  cleanup(() => controller.abort())
  loading.value = true
  error.value = false
  selected.value = null
  board.value = null
  try {
    const r = await fetch('/api/public-board?date=' + date.value, { signal: controller.signal, credentials: 'omit' })
    if (!r.ok) throw new Error()
    const data = await r.json() as Board
    if (!controller.signal.aborted) board.value = data
  } catch {
    if (!controller.signal.aborted) error.value = true
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}, { immediate: true })
watch([page,business,axis], () => { selected.value = null })
function state(line: Business, i: number) {
  const data = board.value
  if (!data) return 'unavailable'
  if (i < 3) return data.statuses[line.keys[i]]?.status || 'unavailable'
  if (line.id === 'daily') return data.archives === null ? 'unavailable' : data.archives.some(a => a.date === date.value) ? 'visible' : 'missing'
  if (!latest.value) return 'historical'
  return data.feed === null ? 'unavailable' : data.feed.some(p => p.business === line.id) ? 'visible' : 'missing'
}
function detail(line: Business, i: number) {
  if (i === 3) return line.id === 'daily' ? '核对主站月度归档中是否收录所选日期的日报。' : '核对当前线上动态页展示的内容。历史日期没有保留页面快照。'
  if (line.id !== 'daily' && i === 2) return 'X 动态和运动图文共用动态页构建。具体内容是否可见请查看上线核验。'
  if (line.id !== 'daily') return '采集和加工在同一条工作流中执行。两列显示同一次运行的结果。'
  return '显示该工作流在所选北京时间自然日内最近一次启动的运行结果。'
}
const rows = computed(() => axis.value === 'business'
  ? lines.value.map(line => ({ label: line.label, cells: stages.map((_, stage) => ({ line, stage })) }))
  : stages.map((label, stage) => ({ label, cells: lines.value.map(line => ({ line, stage })) })))
const columns = computed(() => axis.value === 'business' ? stages : lines.value.map(l => l.label))
const runs = computed(() => {
  const keys = [...new Set(lines.value.flatMap(l => l.keys))]
  return keys.map(key => ({ key, ...board.value?.statuses[key] })).sort((a,b) => (b.time || '').localeCompare(a.time || ''))
})
const posts = computed(() => (board.value?.feed || []).filter(p => business.value === 'all' || p.business === business.value))
const editions = computed(() => (board.value?.archives || []).filter(a => a.date === date.value))
const issues = computed(() => runs.value.filter(r => ['failure','timed_out','unavailable','cancelled'].includes(r.status || '')))
const time = (value?: string | null) => value && !Number.isNaN(Date.parse(value)) ? new Date(value).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai', hour:'2-digit', minute:'2-digit',hour12:false}) : '—'
const pageTitle = computed(() => pages.find(p => p.id === page.value)?.label)
</script>

<template>
<div class="editorial">
  <aside class="board-side">
    <div class="mast-logo"><BrandMark /></div>
    <nav aria-label="后台导航"><small>工作台</small>
      <button v-for="p in pages" :key="p.id" :aria-current="page === p.id ? 'page' : undefined" @click="page=p.id">{{ p.label }}</button>
      <template v-if="isLoggedIn"><small>站主管理</small><button v-for="[key,label] in management" :key="key" @click="$emit('manage',key)">{{ label }}</button></template>
    </nav>
    <div class="board-side-foot"><b>{{ isLoggedIn ? '站主' : '游客只读' }}</b>
      <button v-if="authUser" @click="logout">退出登录</button>
      <button v-else :disabled="authBusy" @click="loginWithGithub">{{ authBusy ? '正在登录…' : '站主登录' }}</button>
    </div>
  </aside>
  <main class="board-main">
    <header class="board-mast"><span>管理后台 <i>/</i> {{ pageTitle }}</span><span class="date-stamp">北京时间 · UTC+8</span></header>
    <section class="board-content">
      <div v-if="authError" role="status" class="board-note">{{ authError }}</div>
      <div class="board-heading"><h1>{{ pageTitle }}</h1><span class="mode">{{ isLoggedIn ? '站主模式' : authUser && authLoading ? '正在验证' : '只读模式' }}</span></div>
      <div class="filters"><div class="business-tabs" aria-label="业务线"><button v-for="b in [{id:'all',label:'全部业务'},...businesses]" :key="b.id" :aria-pressed="business===b.id" @click="business=b.id">{{ b.label }}</button></div>
        <label class="day-picker">业务日 <select v-model="date"><option v-for="d in days" :key="d" :value="d">{{ d }}</option></select></label></div>
      <div v-if="loading" class="board-note" role="status">正在读取运行记录和已发布内容…</div>
      <div v-else-if="error" class="board-note" role="alert">暂时无法读取看板。<button class="text-action" @click="refresh++">重新加载</button></div>
      <template v-else-if="board">
        <section v-if="page==='overview'" class="board-panel">
          <div class="panel-head"><h2>业务阶段</h2><div class="axis"><button :aria-pressed="axis==='business'" @click="axis='business'">按业务</button><button :aria-pressed="axis==='stage'" @click="axis='stage'">按阶段</button></div></div>
          <div class="scroll-table"><table class="matrix"><thead><tr><th>{{ axis==='business' ? '业务线' : '阶段' }}</th><th v-for="c in columns" :key="c">{{ c }}</th></tr></thead><tbody>
            <tr v-for="r in rows" :key="r.label"><th scope="row">{{ r.label }}</th><td v-for="c in r.cells" :key="c.line.id+c.stage">
              <button class="cell-status" :data-status="state(c.line,c.stage)" :aria-label="c.line.label+'，'+stages[c.stage]+'，'+labels[state(c.line,c.stage)]+'。查看详情'" @click="selected=c"><i></i>{{ labels[state(c.line,c.stage)] }}</button>
            </td></tr></tbody></table></div>
          <div v-if="selected" class="detail-inline" aria-live="polite"><strong>{{ selected.line.label }} · {{ stages[selected.stage] }} · {{ labels[state(selected.line,selected.stage)] }}</strong>
            <button @click="selected=null" aria-label="关闭详情">×</button><p>{{ detail(selected.line,selected.stage) }} <span v-if="selected.stage<3">{{ tasks[selected.line.keys[selected.stage]] }} · {{ time(board.statuses[selected.line.keys[selected.stage]]?.time) }}</span></p></div>
        </section>
        <div :class="{'board-columns':page==='overview'}">
          <section v-if="page!=='published'" class="board-panel"><div class="panel-head"><h2>{{ page==='overview' ? '最近工作流' : '工作流记录' }}</h2><span>各任务最近一次</span></div>
            <table class="simple-table"><thead><tr><th>任务</th><th>开始时间</th><th>状态</th></tr></thead><tbody>
              <tr v-for="r in runs" :key="r.key"><td>{{ tasks[r.key] }}</td><td class="mono">{{ time(r.time) }}</td><td><span class="cell-status" :data-status="r.status"><i></i>{{ labels[r.status || 'unavailable'] }}</span></td></tr>
            </tbody></table>
          </section>
          <section v-if="page==='overview'" class="board-panel"><div class="panel-head"><h2>需关注</h2><span>{{ issues.length }} 项</span></div>
            <div v-if="!issues.length" class="empty">已读取的工作流中未发现异常。</div><div v-for="r in issues" :key="r.key" class="issue-row"><b>{{ tasks[r.key] }}</b><span class="cell-status" :data-status="r.status">{{ labels[r.status!] }}</span></div>
          </section>
        </div>
        <section v-if="page!=='runs'" class="board-panel"><div class="panel-head"><h2>已发布内容</h2><button v-if="page==='overview'" class="text-action" @click="page='published'">查看全部 →</button></div>
          <template v-if="business==='daily' || business==='all'"><div class="sub-head">AI 日报 <span>所选业务日</span></div>
            <div v-for="a in editions" :key="a.date" class="content-row"><span class="row-source">{{ a.count }} 篇</span><span>{{ a.title || '日报已归档' }}</span><small>{{ a.source }}</small></div>
            <div v-if="!editions.length" class="empty">{{ board.archives===null ? '暂时无法读取公开归档。' : '所选日期尚无公开日报。' }}</div></template>
          <template v-if="business!=='daily'"><div class="sub-head">动态页 <span>当前线上可见</span></div>
            <div v-for="(p,i) in (page==='overview' ? posts.slice(0,4) : posts)" :key="i" class="content-row"><span class="row-source">{{ p.business==='fitness' ? '运动图文' : 'X 动态' }}</span><span :title="p.title">{{ p.title }}</span><small>{{ p.author }}</small></div>
            <div v-if="!posts.length" class="empty">{{ !latest ? '仅当天支持动态页可见性核验。' : board.feed===null ? '暂时无法读取动态页。' : '当前页面没有这类动态。' }}</div></template>
        </section>
      </template>
    </section>
  </main>
</div>
</template>
