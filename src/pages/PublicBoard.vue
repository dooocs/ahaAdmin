<script setup lang="ts">
import { computed, ref, watch, toRefs, onDeactivated } from 'vue'
import { publicPageLabels, pipelineStages as stages, type PublicPage } from '../navigation/workspace'
import BoardDrawer, { type BoardDetail } from '../components/BoardDrawer.vue'
import { useSupabase } from '../composables/useSupabase'

const page = defineModel<PublicPage>('page', { required: true })
const date = defineModel<string>('date', { required: true })
const emit = defineEmits<{ collectionLog: [date: string] }>()
const { authError, isLoggedIn } = useSupabase()
const props = defineProps<{ dates: string[]; today: string }>()
const { today } = toRefs(props)
const businesses = [
  { id: 'daily', label: 'AI 日报', keys: ['daily-collect','daily-process','daily-build'] },
  { id: 'feed', label: 'X 动态', keys: ['feed-process','feed-process','feed-build'] },
  { id: 'fitness', label: '运动图文', keys: ['fitness-process','fitness-process','feed-build'] },
]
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
type Run = { status: string; time: string | null; id?: number; number?: number }
type Edition = { date: string; count: number; title: string; source: string }
type Post = { author: string; published: string; title: string; business: string }
interface Board { date: string; archives: Edition[] | null; feed: Post[] | null; statuses: Record<string, Run>; history?: Record<string, Run[] | null> }
const business = ref('all')
const axis = ref('stage')
const view = ref<'cards'|'table'>('cards')
const lanes = ['采集', '加工', '展示']
const mobileLane = ref(0)
const board = ref<Board | null>(null)
const loading = ref(true)
const error = ref(false)
const refresh = ref(0)
const selected = ref<BoardDetail | null>(null)
onDeactivated(() => { selected.value = null })
const lines = computed(() => businesses.filter(b => business.value === 'all' || b.id === business.value))
const latest = computed(() => date.value === today.value)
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
watch([page,business,axis,view], () => { selected.value = null })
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
const workflowIndex: Partial<Record<PublicPage, number>> = { collection: 0, processing: 1, builds: 2 }
const runs = computed(() => {
  const stageIndex = workflowIndex[page.value]
  const keys = [...new Set(lines.value.flatMap(line => stageIndex === undefined ? line.keys : [line.keys[stageIndex]]))]
  return keys.map(key => ({ key, ...board.value?.statuses[key] })).sort((a,b) => (b.time || '').localeCompare(a.time || ''))
})
const progressPage = computed(() => page.value === 'collection' || page.value === 'processing')
function runCount(key: string) {
  const history = board.value?.history?.[key]
  if (!history) return '—'
  return history.filter(run => run.status === 'success').length + ' / ' + history.length
}
const historyPage = computed(() => page.value === 'workflows' || page.value === 'builds')
const displayRuns = computed(() => {
  if (!historyPage.value || !board.value?.history) return runs.value
  return runs.value.flatMap(last => {
    const history = board.value?.history?.[last.key]
    return history ? history.map(run => ({ ...run, key: last.key })) : [last]
  }).sort((a, b) => (b.time || '').localeCompare(a.time || ''))
})
const repos: Record<string, string> = {
  'daily-collect':'octopus', 'daily-process':'ahaIndexSync', 'daily-build':'ahaIndex2',
  'feed-process':'octopus', 'fitness-process':'octopus', 'feed-build':'ahaIndex2',
}
function runLinks(key: string, run?: Partial<Run>) {
  return {
    logUrl: isLoggedIn.value && run?.id ? 'https://github.com/dooocs/' + repos[key] + '/actions/runs/' + run.id : undefined,
    collectionLog: isLoggedIn.value && repos[key] === 'octopus',
  }
}
function openCollectionLog() {
  selected.value = null
  emit('collectionLog',date.value)
}
const posts = computed(() => (board.value?.feed || []).filter(p => business.value === 'all' || p.business === business.value))
const editions = computed(() => (board.value?.archives || []).filter(a => a.date === date.value))
const issues = computed(() => runs.value.filter(r => ['failure','timed_out','unavailable','cancelled'].includes(r.status || '')))
const time = (value?: string | null) => value && !Number.isNaN(Date.parse(value)) ? new Date(value).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai', hour:'2-digit', minute:'2-digit',hour12:false}) : '—'
const pageTitle = computed(() => publicPageLabels[page.value])

function openStage(line: Business, stage: number) {
  const key = line.keys[Math.min(stage, 2)]
  const fields = [
    { label: '业务', value: line.label }, { label: '阶段', value: stages[stage] },
    { label: '业务日', value: date.value }, { label: '状态', value: labels[state(line,stage)] },
  ]
  if (stage < 3) fields.push({ label: '开始时间', value: time(board.value?.statuses[key]?.time) })
  if (stage === 2) fields.push({ label: '上线核验', value: labels[state(line,3)] })
  selected.value = { title: stage === 3 ? line.label + '上线核验' : tasks[key], fields, note: detail(line,stage), ...(stage < 3 ? runLinks(key,board.value?.statuses[key]) : {}) }
}
function openRun(run: typeof runs.value[number]) {
  const sources = businesses.filter(line => line.keys.includes(run.key))
  selected.value = {
    title: tasks[run.key],
    fields: [{label:'业务', value:sources.map(line=>line.label).join('、')}, {label:'业务日',value:date.value},
      {label:'开始时间',value:time(run.time)}, {label:'状态',value:labels[run.status || 'unavailable']}],
    ...runLinks(run.key,run),
    note: historyPage.value ? '所选业务日内启动的工作流运行。' : detail(sources[0], sources[0].keys.indexOf(run.key)),
  }
}
function openEdition(item: Edition) {
  selected.value = { title: item.title || '已归档日报', fields: [
    {label:'业务',value:'AI 日报'},{label:'归档日期',value:item.date},{label:'收录',value:item.count+' 篇'},
    {label:'头条来源',value:item.source || '—'}], note:'此记录来自主站已公开的日报归档。' }
}
function openPost(post: Post) {
  selected.value = { title: post.author || '已发布动态', fields:[
    {label:'业务',value:post.business === 'fitness' ? '运动图文' : 'X 动态'},
    {label:'发布时间',value:post.published || '—'}, {label:'来源',value:'主站动态页'}], note:post.title }
}
</script>

<template>
  <section class="board-content">
    <div v-if="authError" role="status" class="board-note">{{ authError }}</div>
    <header class="page-intro">
      <h1>{{ pageTitle }}</h1>
      <label class="calendar-control">
        <svg width="15" height="15" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/></svg>
        <select v-model="date" aria-label="业务日（北京时间）">
          <option v-for="day in dates" :key="day" :value="day">{{ day }}</option>
        </select>
      </label>
    </header>
    <div class="board-controls">
      <div v-if="page==='overview'" class="view-tabs" aria-label="视图">
        <button type="button" :aria-pressed="view==='cards'" @click="view='cards'">看板</button>
        <button type="button" :aria-pressed="view==='table'" @click="view='table'">表格</button>
      </div>
      <div class="business-tabs" aria-label="业务筛选">
        <button v-for="b in [{id:'all',label:'全部业务'},...businesses]" :key="b.id"
          :aria-pressed="business===b.id" @click="business=b.id">{{ b.label }}</button>
      </div>
    </div>
    <p v-if="loading" role="status" class="board-note">正在读取数据…</p>
    <p v-else-if="error" role="alert" class="board-note">暂时无法读取看板。<button class="text-action" @click="refresh++">重新加载</button></p>
    <template v-else-if="board">
      <template v-if="page==='overview'">
        <div v-if="issues.length" class="issue-strip">
          <strong>需关注 {{ issues.length }} 项</strong>
          <button v-for="r in issues" :key="r.key" @click="openRun(r)">{{ tasks[r.key] }} · {{ labels[r.status!] }} <span>›</span></button>
        </div>
        <template v-if="view==='cards'">
          <div class="lane-picker" aria-label="看板阶段">
            <button v-for="(lane,i) in lanes" :key="lane" :aria-pressed="mobileLane===i" @click="mobileLane=i">{{ lane }}</button>
          </div>
          <div class="kanban">
            <section v-for="(lane,i) in lanes" :key="lane" class="lane" :class="{ 'mobile-active': mobileLane===i }">
              <header><i :class="'lane-dot tone-'+i"></i><h2>{{ lane }}</h2><small>{{ lines.length }}</small></header>
              <button v-for="line in lines" :key="line.id" class="flow-card" @click="openStage(line,i)">
                <span class="card-line"><span class="category" :data-business="line.id">{{ line.label }}</span><span class="chevron" aria-hidden="true">›</span></span>
                <strong>{{ tasks[line.keys[i]] }}</strong>
                <span class="card-line"><span class="cell-status" :data-status="state(line,i)"><i></i>{{ labels[state(line,i)] }}</span><time>{{ time(board.statuses[line.keys[i]]?.time) }}</time></span>
                <span v-if="i===2" class="card-line visibility"><span>上线核验</span><span>{{ labels[state(line,3)] }}</span></span>
              </button>
            </section>
          </div>
        </template>
        <section v-else class="board-panel"><div class="panel-head"><h2>业务阶段</h2><div class="axis"><button :aria-pressed="axis==='business'" @click="axis='business'">按业务</button><button :aria-pressed="axis==='stage'" @click="axis='stage'">按阶段</button></div></div>
          <div class="scroll-table"><table class="matrix"><thead><tr><th>{{ axis==='business'?'业务线':'阶段' }}</th><th v-for="c in columns" :key="c">{{ c }}</th></tr></thead>
          <tbody><tr v-for="r in rows" :key="r.label"><th scope="row">{{ r.label }}</th><td v-for="c in r.cells" :key="c.line.id+c.stage"><button class="cell-status" :data-status="state(c.line,c.stage)" :aria-label="c.line.label+'，'+stages[c.stage]+'，查看详情'" @click="openStage(c.line,c.stage)"><i></i>{{ labels[state(c.line,c.stage)] }}</button></td></tr></tbody></table></div>
        </section>
      </template>
      <div :class="{ 'board-columns': page==='overview' }">
        <section v-if="page!=='published'" class="board-panel"><div class="panel-head"><h2>{{ page==='overview'?'最近工作流':historyPage?'当日运行记录':'最近运行状态' }}</h2><small>{{ historyPage ? '按启动时间 · 每项最多 100 条' : '各任务最近一次' }}</small></div>
          <table class="simple-table"><thead><tr><th>任务</th><th v-if="progressPage" title="按工作流启动记录统计，每项最多 100 次">成功 / 运行</th><th>北京时间</th><th>状态</th></tr></thead>
          <tbody><tr v-for="r in displayRuns" :key="r.key + (r.id ?? r.time ?? '')"><td><button class="row-link" @click="openRun(r)">{{ tasks[r.key] }}<small v-if="historyPage && r.number" class="run-caption">#{{ r.number }}</small></button>
              <small v-if="progressPage" class="run-caption">{{ r.key==='daily-collect' || r.key==='daily-process' ? '仅提供工作流状态' : '采集与加工共用一次运行' }}</small></td><td v-if="progressPage" class="mono">{{ runCount(r.key) }}</td><td class="mono">{{ time(r.time) }}</td><td><span class="cell-status" :data-status="r.status"><i></i>{{ labels[r.status || 'unavailable'] }}</span></td></tr></tbody></table>
          <p v-if="historyPage && !displayRuns.length" class="empty">所选业务日没有运行记录。</p>
        </section>
        <section v-if="page==='published'||page==='overview'" class="board-panel">
          <div v-if="page==='overview'" class="panel-head"><h2>已发布内容</h2><button class="text-action" @click="page='published'">查看全部 →</button></div>
          <template v-if="business==='all'||business==='daily'"><div class="sub-head">AI 日报 <small>所选业务日</small></div>
            <button v-for="a in editions" :key="a.date" class="content-row" @click="openEdition(a)"><span class="row-source">{{ a.count }} 篇</span><span>{{ a.title || '日报已归档' }}</span><small>{{ a.source }}</small></button>
            <div v-if="!editions.length" class="empty">{{ board.archives===null?'暂时无法读取公开归档。':'所选日期尚无公开日报。' }}</div></template>
          <template v-if="business!=='daily'"><div class="sub-head">动态页 <small>当前线上可见</small></div>
            <button v-for="(p,i) in (page==='overview'?posts.slice(0,4):posts)" :key="i" class="content-row" @click="openPost(p)"><span class="row-source">{{ p.business==='fitness'?'运动图文':'X 动态' }}</span><span>{{ p.title }}</span><small>{{ p.author }}</small></button>
            <div v-if="!posts.length" class="empty">{{ !latest?'仅当天支持动态页可见性核验。':board.feed===null?'暂时无法读取动态页。':'当前页面没有这类动态。' }}</div></template>
        </section>
      </div>
    </template>
    <BoardDrawer v-if="selected" :item="selected" @close="selected=null" @collection-log="openCollectionLog" />
  </section>
</template>
