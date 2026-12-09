<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useSupabase } from '@/composables/useSupabase'
import { dispatchOpsTask } from '@/composables/useAdminOps'
import { useSettings } from '@/composables/useSettings'

defineEmits<{ configure: [] }>()
type Slot = 'portrait' | 'pet' | 'joke'
interface Photo { id: string; src: string; caption: string; credit: string; license: string; source_url: string }
interface Edition {
  edition_date: string; revision: number; hidden: boolean; verified_at: string | null; ready: boolean
  payload: {portrait: Photo; pet: Photo; joke: {id: string; text: string}}
}
interface Candidate {kind: Slot; id: string; label: string}
const { supabase } = useSupabase()
const { settings } = useSettings()
const today = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const start = ref(today), selected = ref(today), editions = ref<Edition[]>([]), candidates = ref<Candidate[]>([])
const loading = ref(false), busy = ref(false), message = ref(''), problem = ref(''), replacement = ref('')
const slot = ref<Slot>('portrait')
const slots: Slot[] = ['portrait','pet','joke']
const photoSlots = ['portrait','pet'] as const
const labels: Record<Slot,string> = {portrait:'人物摄影', pet:'萌宠', joke:'原创笑话'}
let request = 0
function shift(date: string, days: number) { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+days); return d.toISOString().slice(0,10) }
const dates = computed(() => Array.from({length:7}, (_,i) => shift(start.value,i)))
const byDate = computed(() => new Map(editions.value.map(e => [e.edition_date,e])))
const current = computed(() => byDate.value.get(selected.value))
const newJoke = ref('')
const pendingWithdrawal = ref<Photo | null>(null)
const choices = computed(() => candidates.value.filter(c => c.kind === slot.value))
function weekday(d: string) {return new Intl.DateTimeFormat('zh-CN',{weekday:'short',timeZone:'Asia/Shanghai'}).format(new Date(d+'T12:00:00Z'))}
function status(e?: Edition) { return !e ? '待排期' : e.hidden ? '已隐藏' : !e.ready ? '素材待替换' : e.verified_at ? '已发布' : '已排期' }
async function availableStock() {
  const rows: Candidate[] = []
  const pageSize = 250
  for (let offset = 0; ; offset += pageSize) {
    const page = await supabase.value.from('sync_break_available').select('kind,id,label')
      .order('kind').order('id').range(offset, offset + pageSize - 1)
    if (page.error) throw page.error
    rows.push(...page.data as Candidate[])
    if (page.data.length < pageSize) return rows
  }
}
async function loadItems() {
  const id = ++request
  loading.value = true; problem.value = ''
  try {
    const [calendar, stock] = await Promise.all([
      supabase.value.from('sync_break_calendar').select('edition_date,revision,hidden,verified_at,ready,payload').gte('edition_date',start.value).lte('edition_date',shift(start.value,6)).order('edition_date'),
      availableStock(),
    ])
    if (calendar.error) throw calendar.error
    if (id === request) { editions.value = calendar.data as Edition[]; candidates.value = stock }
  } catch (e: any) {
    if (id === request) { editions.value = []; candidates.value = []; problem.value = e.message }
  } finally { if (id === request) loading.value = false }
}
function setStart(d: string) { if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return; selected.value = d; start.value = d }
watch(start, loadItems)
watch([slot, selected], () => { replacement.value = ''; pendingWithdrawal.value = null; message.value = '' })
async function action(fn: () => Promise<void>) {
  if (busy.value || settings.isTest) return
  busy.value = true; problem.value = ''; message.value = ''
  try { await fn() } catch (e: any) { problem.value = e.message } finally { busy.value = false }
}
function dispatch(task: string) {
  return action(async () => {
    await dispatchOpsTask(supabase.value, task, task === 'sync.plan_break' ? {start:start.value} : {})
    message.value = '任务已提交。执行完成后刷新排期即可查看结果。'
  })
}
function addJoke() {
  return action(async () => {
    const body = newJoke.value.trim()
    if (body.length < 4 || body.length > 220) throw Error('笑话需要 4 到 220 个字')
    const {error} = await supabase.value.from('sync_break_jokes').insert({body})
    if (error) throw Error(error.code === '23505' ? '库存已有这条笑话' : error.message)
    newJoke.value = ''; await loadItems(); message.value = '原创笑话已入库。'
  })
}
function withdrawPhoto() {
  const photo = pendingWithdrawal.value
  if (!photo) return
  return action(async () => {
    const {data,error} = await supabase.value.rpc('sync_withdraw_break_photo',{p_id:photo.id})
    if (error) throw error
    pendingWithdrawal.value = null; await loadItems()
    message.value = '已撤回图片。受影响日期：' + (data || []).join('、') + '。替换后可重新发布。'
  })
}
function edit(which: Slot | 'hide' | 'show') {
  const e = current.value
  if (!e) return
  return action(async () => {
    const result = await supabase.value.rpc('sync_edit_break',{p_date:e.edition_date,p_revision:e.revision,p_slot:which,p_id:which==='hide'||which==='show'?null:replacement.value})
    if (result.error) throw result.error
    replacement.value = ''; await loadItems()
    message.value = e.edition_date === today ? '已保存。发布动态后可在线上看到新版本。' : '已保存当日排期。'
  })
}
onMounted(loadItems)
defineExpose({loadItems})
</script>

<template>
  <section class="break-page">
    <header class="break-header"><div><div class="overline">动态 / 编辑台</div><h1>每日茶歇</h1></div>
      <div class="actions"><button class="btn-secondary" @click="$emit('configure')">采集源</button><button class="btn-secondary" :disabled="loading" @click="loadItems">刷新排期</button></div>
    </header>
    <div class="break-tools">
      <div><span class="overline">可用库存</span><div class="stock"><span v-for="s in slots" :key="s">{{labels[s]}} <strong>{{candidates.filter(c=>c.kind===s).length}}</strong></span></div></div>
      <div class="actions"><button class="btn-secondary" :disabled="busy || settings.isTest" @click="dispatch('octopus.weekly_sources')">每周补库</button><button class="btn-primary" :disabled="busy || settings.isTest" @click="dispatch('sync.plan_break')">排七天</button></div>
    </div>
    <details class="add-joke"><summary>补充原创笑话</summary><form @submit.prevent="addJoke"><input v-model="newJoke" minlength="4" maxlength="220" required aria-label="原创笑话" placeholder="写一条原创笑话"><button class="btn-secondary" :disabled="busy || settings.isTest">加入库存</button></form></details>
    <p v-if="settings.isTest" class="feedback">当前查看共享茶歇库存。切换到生产后可编辑排期。</p>
    <p v-if="problem" class="feedback error" role="alert">{{problem}}</p><p v-if="message" class="feedback" role="status">{{message}}</p>
    <div class="week-nav"><h2>七日排期</h2><div class="actions"><button aria-label="上一周" @click="setStart(shift(start,-7))">←</button><input type="date" aria-label="排期首日" :value="start" @change="setStart(($event.target as HTMLInputElement).value)"><button aria-label="下一周" @click="setStart(shift(start,7))">→</button></div></div>
    <div class="week"><button v-for="d in dates" :key="d" :class="{active:d===selected}" :aria-pressed="d===selected" @click="selected=d"><small>{{weekday(d)}}</small><b>{{d.slice(5).replace('-',' / ')}}</b><small>{{ status(byDate.get(d)) }}</small></button></div>
    <div v-if="current" class="editor">
      <div class="edition-head"><div><span class="overline">{{selected}} · 第 {{current.revision}} 版</span><h2>当日内容</h2></div>
        <div class="actions"><button v-if="selected===today" class="btn-secondary" :disabled="busy || settings.isTest" @click="dispatch('site.feed_deploy')">发布今日动态</button>
        <button class="btn-secondary" :disabled="busy || settings.isTest" @click="edit(current.hidden?'show':'hide')">{{ current.hidden ? '恢复展示' : '隐藏本期' }}</button></div></div>
      <div class="photo-pair"><figure v-for="s in photoSlots" :key="s"><img :src="current.payload[s].src" :alt="current.payload[s].caption"><figcaption><small>{{labels[s]}}</small><b>{{current.payload[s].caption}}</b><a :href="current.payload[s].source_url" target="_blank" rel="noreferrer">{{current.payload[s].credit}} · {{current.payload[s].license}}</a><button class="withdraw" :disabled="busy || settings.isTest" @click="pendingWithdrawal=current.payload[s]">撤回图片</button></figcaption></figure></div>
      <div v-if="pendingWithdrawal" class="feedback" role="alert">撤回「{{pendingWithdrawal.caption}}」会使引用它的排期暂停展示。
        <button class="btn-secondary" @click="pendingWithdrawal=null">取消</button> <button class="btn-secondary" :disabled="busy" @click="withdrawPhoto">确认撤回</button></div>
      <div class="joke"><span class="overline">原创笑话</span><p>{{current.payload.joke.text}}</p></div>
      <div class="replace"><select aria-label="替换栏位" v-model="slot"><option v-for="s in slots" :key="s" :value="s">{{labels[s]}}</option></select>
        <select v-model="replacement" aria-label="候选素材"><option value="">选择替换素材</option><option v-for="c in choices" :key="c.id" :value="c.id">{{c.label}}</option></select>
        <button class="btn-secondary" :disabled="!replacement || busy || settings.isTest" @click="edit(slot)">替换这一项</button></div>
    </div>
    <p v-else-if="!problem" class="empty">{{loading ? '正在读取排期…' : '这一天尚未排期。补足三类素材后，点击「排七天」。'}}</p>
  </section>
</template>

<style scoped>
.withdraw{width:fit-content;color:var(--text-muted);font-size:11px;text-decoration:underline}.add-joke{margin:10px 0;color:var(--text-muted);font-size:13px}.add-joke summary{cursor:pointer}.add-joke form{display:flex;gap:8px;margin:8px 0}.add-joke input{flex:1;background:var(--bg);border:1px solid var(--border);border-radius:5px;padding:6px}
.break-page{overflow:auto;height:100%;width:100%;padding:clamp(18px,3vw,42px);color:var(--text)}
.break-header,.break-tools,.week-nav,.edition-head,.actions,.stock,.replace{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.break-header h1{font-size:32px;font-weight:750;letter-spacing:-.05em;margin:2px 0}.overline,.week small,figcaption small{font:11px var(--mono,monospace);color:var(--text-muted);letter-spacing:.08em}
.break-tools,.editor,.empty{border:1px solid var(--border);border-radius:14px;background:var(--surface,var(--bg-raised));padding:20px;margin-top:20px}
.stock{justify-content:flex-start;margin-top:6px;gap:22px;font-size:13px}.stock strong{font:600 19px var(--mono,monospace);color:var(--accent-bright,var(--text))}
.week-nav{margin:24px 0 10px}.break-page h2{font-size:18px;font-weight:700}.week-nav input,.replace select,.week-nav button{background:var(--bg);padding:6px 10px;border:1px solid var(--border);border-radius:6px;color:var(--text)}
.week{display:grid;grid-template-columns:repeat(7,minmax(77px,1fr));gap:6px;overflow-x:auto}.week button{display:grid;gap:5px;padding:12px 8px;text-align:left;border:1px solid var(--border);border-radius:9px}.week button.active{background:var(--green-glow);border-color:var(--green)}.week b{font-size:16px}
.photo-pair{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:14px 0}.photo-pair figure{margin:0;min-width:0}.photo-pair img{width:100%;height:clamp(130px,19vw,230px);object-fit:cover;object-position:50% 28%;border-radius:8px}.photo-pair figcaption{display:grid;gap:2px;margin-top:7px}.photo-pair a{font-size:11px;color:var(--text-muted);overflow-wrap:anywhere}.joke{padding:12px 0 16px;border-bottom:1px solid var(--border)}.joke p{font-size:16px;margin-top:5px}.replace{justify-content:flex-start;margin-top:12px}.replace select{max-width:52%}.feedback,.empty{font-size:13px;margin-top:12px}.error{color:var(--red,#df756a)}
</style>
