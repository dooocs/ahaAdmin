<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import ReadNotice from '@/components/ReadNotice.vue'
import { useSupabase } from '@/composables/useSupabase'
import { listOctopusScraperConfigs } from '@/composables/useOctopus'
import { fetchCollectionReference } from '@/composables/useAdminOps'
import { buildSourceDirectory, platformLabels, platforms, type CollectionReference, type Identity, type Platform } from '@/lib/collectionSources'
import type { ScraperConfigRow } from '@/types/octopus'

const { supabase } = useSupabase()
const inputs = shallowRef<{ configs: ScraperConfigRow[]; reference: CollectionReference } | null>(null)
const names = shallowRef<Identity[]>([])
const busy = ref(false)
const error = ref('')
const filter = ref<Platform | 'all'>('all')
const query = ref('')
const page = ref(1)
const size = 12
const filters = [{ id: 'all', label: '全部' }, ...platforms.map(id => ({ id, label: platformLabels[id] }))] as const

const directory = computed(() => inputs.value ? buildSourceDirectory(inputs.value.configs, inputs.value.reference, names.value) : null)
const counts = computed(() => {
  const tally = { all: 0, website: 0, x: 0, instagram: 0, weibo: 0 }
  for (const row of directory.value?.rows || []) { tally.all++; tally[row.kind]++ }
  return tally
})
const filtered = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return (directory.value?.rows || []).filter(row => (filter.value === 'all' || row.kind === filter.value) && (!needle || row.search.includes(needle)))
})
const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / size)))
const offset = computed(() => (page.value - 1) * size)
const visible = computed(() => filtered.value.slice(offset.value, offset.value + size))
watch([filter, query], () => { page.value = 1 }, { flush: 'sync' })
watch(pages, total => { page.value = Math.min(page.value, total) }, { flush: 'sync' })

async function load() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const [configs, reference] = await Promise.all([listOctopusScraperConfigs(supabase.value), fetchCollectionReference(supabase.value)])
    inputs.value = { configs, reference }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String((cause as { message?: string })?.message || cause)
  } finally {
    busy.value = false
  }
}

// A configured source is visible even if it has never published a post or has no profile on file.
async function loadNames() {
  const [observations, people] = await Promise.allSettled([
    supabase.value.from('octp_raw_item_observations').select('author_id,display_name:extra->>display_name')
      .eq('sub_source_type', 'x_feed_accounts').order('source_published_date', { ascending: false, nullsFirst: false }).limit(500),
    supabase.value.from('persons').select('x_handle,name,name_zh').not('x_handle', 'is', null),
  ])
  const found = new Map<string, Identity>()
  if (observations.status === 'fulfilled') {
    for (const post of observations.value.data || []) {
      const key = post.author_id?.toLowerCase()
      if (key && typeof post.display_name === 'string' && post.display_name && !found.has(key)) {
        found.set(key, { x_handle: post.author_id, name: post.display_name })
      }
    }
  }
  if (people.status === 'fulfilled') {
    for (const person of people.value.data || []) {
      if (person.x_handle && (person.name || person.name_zh)) found.set(person.x_handle.replace(/^@/, '').toLowerCase(), person)
    }
  }
  names.value = [...found.values()]
}
onMounted(() => { void load(); void loadNames() })
</script>

<template>
  <div class="board-content source-directory">
    <header class="page-intro">
      <h1>采集来源</h1>
      <button type="button" class="text-action" :disabled="busy" @click="load">{{ busy ? '读取中…' : '刷新' }}</button>
    </header>
    <p class="directory-scope">已启用定时采集的网站和账号</p>
    <div class="board-controls">
      <div class="business-tabs" role="group" aria-label="按来源类型筛选">
        <button v-for="item in filters" :key="item.id" type="button" :aria-pressed="filter === item.id" @click="filter = item.id">
          {{ item.label }}<span v-if="directory" class="tab-count">{{ counts[item.id] }}</span>
        </button>
      </div>
      <label class="search-wrap">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg>
        <input v-model="query" class="search-input" type="search" aria-label="搜索来源名称、网址或账号" placeholder="搜索名称、网址或账号">
      </label>
    </div>

    <ReadNotice v-if="error" :title="directory ? '刷新失败，当前显示上次读取的来源。' : '采集来源读取失败。'" :detail="error" @retry="load" />
    <ReadNotice v-if="inputs?.reference.stateUnconfirmed" title="定时任务的启停状态暂时无法核实，当前按工作流配置的时间展示。" @retry="load" />
    <ReadNotice v-if="directory?.issues.length" title="部分采集配置缺少可识别的来源，下表仅统计已识别的来源。" :detail="directory.issues.join('；')" @retry="load" />
    <p v-if="busy && !directory" class="board-note" role="status">正在读取采集配置和定时计划…</p>

    <template v-if="directory">
      <div class="scroll-table">
        <table class="simple-table source-table" aria-label="已启用定时采集的来源">
          <thead><tr><th scope="col">类型</th><th scope="col">名称</th><th scope="col">网址 / 账号</th><th scope="col" class="frequency">采集频率 <small>北京时间</small></th></tr></thead>
          <tbody>
            <tr v-for="row in visible" :key="row.id">
              <td class="platform">{{ platformLabels[row.kind] }}</td>
              <th scope="row">{{ row.name }}<small class="mobile-frequency">{{ row.schedules.join('，另有') }}</small></th>
              <td><a :class="{ 'website-link': row.kind === 'website' }" :href="row.href" target="_blank" rel="noopener noreferrer" :title="row.href">{{ row.address }}</a></td>
              <td class="frequency"><span v-for="(schedule, index) in row.schedules" :key="schedule">{{ index ? '另有' : '' }}{{ schedule }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="!filtered.length" class="board-note" role="status">
        {{ query.trim() ? '没有匹配的来源。' : '当前筛选下没有已启用定时采集的来源。' }}
        <button v-if="query.trim()" type="button" class="text-action" @click="query = ''">清除搜索</button>
      </p>
      <footer class="source-footer">
        <span aria-live="polite">{{ filtered.length ? (offset + 1) + '–' + (offset + visible.length) + ' / ' : '' }}{{ filtered.length }} 个来源<span class="mobile-timezone"> · 北京时间</span></span>
        <nav v-if="pages > 1" class="axis" aria-label="来源分页">
          <button type="button" :disabled="page === 1" @click="page--">上一页</button>
          <span>{{ page }} / {{ pages }}</span>
          <button type="button" :disabled="page === pages" @click="page++">下一页</button>
        </nav>
      </footer>
    </template>
  </div>
</template>

<style scoped>
.source-directory { width:100%; flex:1; min-height:0; overflow:auto; margin:0 auto; }
.directory-scope { margin-top:3px; color:var(--text-dim); font-size:12px; }
.source-directory button:disabled { opacity:.45; cursor:default; }
.business-tabs { flex-wrap:wrap; }
.tab-count { margin-left:4px; font-size:11px; font-variant-numeric:tabular-nums; color:var(--text-dim); }
.search-wrap { display:block; width:min(226px,100%); }
.search-input { font-family:var(--sans); }
.source-table thead th:first-child { width:11%; }
.source-table thead th:nth-child(2) { width:26%; }
.source-table thead th:last-child { width:28%; }
.source-table tbody th { font-weight:600; }
.source-table td,.source-table tbody th { overflow-wrap:anywhere; line-height:1.5; }
.source-table .platform,.source-table small,.source-footer { color:var(--text-dim); }
.source-table a { color:var(--accent-bright); text-decoration:underline; text-decoration-color:var(--border); text-underline-offset:3px; }
.source-table a:hover { text-decoration-color:currentColor; }
.frequency small { margin-left:3px; font-weight:400; }
.frequency span,.mobile-frequency { display:block; }
.frequency span+span,.mobile-frequency { color:var(--text-dim); font-size:11px; font-weight:400; }
.mobile-frequency,.mobile-timezone { display:none; }
.source-footer { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:5px 8px; padding:9px 4px; font-size:12px; }
.source-footer span { font-variant-numeric:tabular-nums; }
@media (max-width:680px) {
  .search-wrap { width:100%; }
  .source-table thead th:first-child { width:62px; }
  .source-table .platform { font-size:11px; white-space:nowrap; }
  .source-table .website-link { display:block; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
  .source-table thead th:nth-child(2) { width:39%; }
  .source-table .frequency { display:none; }
  .mobile-frequency { display:block; }
  .mobile-timezone { display:inline; }
}
</style>
