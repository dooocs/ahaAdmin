<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useSupabase } from '@/composables/useSupabase'
import { useToast } from '@/composables/useToast'
import ModalWrapper from '@/components/ModalWrapper.vue'

interface Subscription {
  sub_source_type: string
  source_name: string
  source_type: string
  content_type: string
  source_tag: string
  priority: number
  enabled: boolean
}
interface Channel {
  sub_source_type: string
  name: string
  source_type: string
  item_type: string
  priority: number
  enabled: boolean
  collection_schedule: string | null
  archived_at: string | null
}
const { supabase } = useSupabase()
const { showToast } = useToast()
const channels = ref<Channel[]>([])
const subscriptions = ref<Subscription[]>([])
const busy = ref(false)
const saving = ref(false)
const error = ref('')
const search = ref('')
const filter = ref('all')
const draft = ref<Subscription | null>(null)
const existing = computed(() => new Map(subscriptions.value.map(s => [s.sub_source_type, s])))
const enabledCount = computed(() => channels.value.filter(c => !c.archived_at && existing.value.get(c.sub_source_type)?.enabled).length)
const emit = defineEmits<{ count: [value: number]; navigate: [tab: string] }>()
watch(enabledCount, value => emit('count', value))
const rows = computed(() => channels.value.filter(c => !c.archived_at || existing.value.has(c.sub_source_type)).map(channel => {
  const subscription = existing.value.get(channel.sub_source_type) || {
    sub_source_type: channel.sub_source_type, source_name: channel.name, source_type: channel.source_type,
    content_type: channel.item_type, source_tag: channel.sub_source_type, priority: channel.priority, enabled: false
  }
  return { channel, subscription }
}).filter(({channel, subscription}) => {
  const text = [channel.name, channel.sub_source_type, subscription.source_name].join(' ').toLowerCase()
  return text.includes(search.value.trim().toLowerCase()) &&
    (filter.value === 'all' || subscription.enabled === (filter.value === 'enabled'))
}))
async function loadItems() {
  busy.value = true
  error.value = ''
  try {
    const [catalog, sources] = await Promise.all([
      supabase.value.from('octp_scraper_configs').select('sub_source_type,name,source_type,item_type,priority,enabled,collection_schedule,archived_at')
        .order('priority').order('sub_source_type'),
      supabase.value.from('sync_daily_sources').select('*').order('priority')
    ])
    if (catalog.error) throw catalog.error
    if (sources.error) throw sources.error
    channels.value = catalog.data || []
    subscriptions.value = sources.data || []
  } catch (e: any) { error.value = e.message }
  finally { busy.value = false }
}
async function save(source: Subscription, toggle = false) {
  if (saving.value) return
  saving.value = true
  try {
    const previous = existing.value.get(source.sub_source_type)
    const { sub_source_type, ...fields } = source
    const table = supabase.value.from('sync_daily_sources')
    const query = previous
      ? table.update(toggle ? { enabled: source.enabled } : fields).eq('sub_source_type', sub_source_type)
      : table.insert(source)
    const { data, error: dbError } = await query.select('*').single()
    if (dbError) throw dbError
    subscriptions.value = [...subscriptions.value.filter(s => s.sub_source_type !== sub_source_type), data]
    draft.value = null
    showToast('日报订阅已保存')
  } catch (e: any) { showToast(e.message) }
  finally { saving.value = false }
}
defineExpose({ loadItems })
onMounted(loadItems)
</script>

<template>
  <div class="page active">
    <section class="flex flex-col h-full w-full overflow-hidden bg-dark-bg">
      <header class="flex items-center justify-between gap-4 px-7 py-5 border-b border-border bg-surface">
        <div>
          <h2 class="text-xl font-extrabold text-text">日报订阅</h2>
          <p class="text-xs text-text-dim mt-1">已订阅 {{ enabledCount }} 个来源 · 测试和生产日报共用此配置</p>
        </div>
        <button type="button" class="btn-secondary" @click="emit('navigate', 'octp-configs')">管理 Octopus 采集 →</button>
      </header>
      <div class="px-7 py-4 flex gap-3 flex-wrap">
        <input v-model="search" class="form-input max-w-xs" aria-label="搜索来源" placeholder="搜索渠道或日报来源名">
        <select v-model="filter" aria-label="订阅状态" class="form-select max-w-36">
          <option value="all">全部来源</option><option value="enabled">已订阅</option><option value="disabled">未订阅</option>
        </select>
        <button class="btn-secondary" :disabled="busy" @click="loadItems">刷新</button>
      </div>
      <p v-if="error" role="alert" class="px-7 text-red">{{ error }}</p>
      <p v-else-if="busy" class="px-7 text-text-dim">正在读取来源…</p>
      <div v-else class="overflow-auto px-7 pb-6">
        <table class="w-full text-left text-sm">
          <thead class="text-text-dim text-xs"><tr><th>Octopus 渠道</th><th>采集状态</th><th>日报来源名</th><th>内容类型</th><th>日报订阅</th><th></th></tr></thead>
          <tbody><tr v-for="{channel, subscription} in rows" :key="channel.sub_source_type">
            <td><strong>{{ channel.name }}</strong><small>{{ channel.sub_source_type }}</small></td>
            <td>{{ channel.archived_at ? '已归档' : !channel.enabled ? '已停采' : channel.collection_schedule === 'daily' ? '每日采集' : '其他批次' }}</td>
            <td>{{ subscription.source_name }}</td><td class="font-mono">{{ subscription.content_type }}</td>
            <td><button type="button" role="switch" :aria-checked="subscription.enabled" :aria-label="channel.name + ' 日报订阅'"
              :disabled="saving || Boolean(channel.archived_at && !subscription.enabled)" :class="['toggle-sub', { active: subscription.enabled }]"
              @click="save({...subscription, enabled: !subscription.enabled}, true)">{{ subscription.enabled ? '已订阅' : '未订阅' }}</button></td>
            <td><button class="btn-secondary" :disabled="saving" @click="draft = {...subscription}">编辑</button></td>
          </tr></tbody>
        </table>
        <p v-if="!rows.length" class="py-8 text-text-dim">没有匹配的来源</p>
      </div>
    </section>
    <ModalWrapper :show="Boolean(draft)" width="440px" @close="draft = null">
      <form v-if="draft" @submit.prevent="save(draft)">
        <h3 class="modal-title">编辑日报订阅</h3><p class="text-text-dim text-xs mb-4 font-mono">{{ draft.sub_source_type }}</p>
        <div class="grid gap-3">
          <label class="form-label">日报来源名<input required v-model.trim="draft.source_name" class="form-input"></label>
          <label class="form-label">来源类型<input required v-model.trim="draft.source_type" class="form-input"></label>
          <label class="form-label">内容类型<input required v-model.trim="draft.content_type" class="form-input"></label>
          <label class="form-label">备用来源标签（采集记录无标签时使用）<input v-model.trim="draft.source_tag" class="form-input"></label>
          <label class="form-label">同一链接的来源优先级（数值越小越优先）<input type="number" required step="1" v-model.number="draft.priority" class="form-input"></label>
        </div>
        <div class="modal-footer"><button type="button" class="btn-secondary" @click="draft = null">取消</button><button class="btn-primary" :disabled="saving">保存</button></div>
      </form>
    </ModalWrapper>
  </div>
</template>

<style scoped>
th, td { padding: 10px 12px; border-bottom: 1px solid var(--border); }
td small { display: block; font-family: var(--mono); font-size: 11px; color: var(--text-dim); }
.toggle-sub { border: 1px solid var(--border); border-radius: 6px; padding: 4px 10px; color: var(--text-dim); }
.toggle-sub.active { color: var(--green); background: var(--green-glow); }
</style>
