<script setup lang="ts">
import ReadNotice from "@/components/ReadNotice.vue"
import { onMounted, ref, shallowRef } from 'vue'
import { useSupabase } from '@/composables/useSupabase'


const emit = defineEmits<{ openDisplayDate: [date: string]; published: [] }>()

const { supabase } = useSupabase()


const subTab = ref<'daily' | 'weekly' | 'monthly'>('daily')
const dailyArchives = shallowRef<any[]>([])
const weeklyArchives = shallowRef<any[]>([])
const monthlyArchives = shallowRef<any[]>([])
const loading = ref(false)
const errors = ref({ daily: '', weekly: '', monthly: '' })

function tierLabel(tier?: string | null) {
  if (tier === 'p90_plus') return 'Top 10%'
  if (tier === 'p70_p90') return 'Top 30%'
  if (tier === 'below_p70') return '常规'
  if (tier === 'insufficient_data') return '样本不足'
  return tier || '-'
}

function tierClass(tier?: string | null) {
  if (tier === 'p90_plus') return 'tag-done'
  if (tier === 'p70_p90') return 'tag-processing'
  return ''
}

async function loadItems() {
  loading.value = true
  errors.value = { daily: '', weekly: '', monthly: '' }
  try {
    const [daily, weekly, monthly] = await Promise.all([
      supabase.value.from('daily_archives').select('*').order('snapshot_date', { ascending: false }).limit(90),
      supabase.value.from('weekly_archives').select('*').order('year', { ascending: false }).order('week_number', { ascending: false }).limit(30),
      supabase.value.from('monthly_archives').select('*').order('month', { ascending: false }).limit(24),
    ])
    dailyArchives.value = daily.data || []
    weeklyArchives.value = weekly.data || []
    monthlyArchives.value = monthly.data || []
    errors.value = { daily: daily.error?.message || '', weekly: weekly.error?.message || '', monthly: monthly.error?.message || '' }
  } catch (e: any) {
    const message = e?.message || String(e)
    errors.value = { daily: message, weekly: message, monthly: message }
  } finally {
    loading.value = false
  }
}

defineExpose({ loadItems })
onMounted(loadItems)
</script>

<template>
  <div class="page active">
    <div class="flex flex-col h-full w-full bg-dark-bg overflow-hidden">
      <div class="flex items-center justify-between gap-4 px-7 py-5 border-b border-border bg-surface flex-wrap">
        <div>
          <h2 class="text-xl font-extrabold text-text tracking-tight">日报归档核验</h2>
          <p class="text-xs text-text-dim mt-1 font-mono">核对生产环境的日报、周报和月报归档</p>
        </div>
        <div class="flex items-center gap-2">
          <div class="flex gap-1 bg-bg p-1 rounded-lg border border-border">
            <button
              type="button"
              class="px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors"
              :style="subTab === 'daily' ? 'background:var(--accent-glow); color:var(--accent-bright);' : 'color:var(--text-muted);'"
              @click="subTab = 'daily'"
            >
              每日归档 ({{ loading || errors.daily ? '—' : dailyArchives.length }})
            </button>
            <button
              type="button"
              class="px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors"
              :style="subTab === 'weekly' ? 'background:var(--accent-glow); color:var(--accent-bright);' : 'color:var(--text-muted);'"
              @click="subTab = 'weekly'"
            >
              周报归档 ({{ loading || errors.weekly ? '—' : weeklyArchives.length }})
            </button>
            <button
              type="button"
              class="px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors"
              :style="subTab === 'monthly' ? 'background:var(--accent-glow); color:var(--accent-bright);' : 'color:var(--text-muted);'"
              @click="subTab = 'monthly'"
            >
              月报归档 ({{ loading || errors.monthly ? '—' : monthlyArchives.length }})
            </button>
          </div>
          <button class="btn-secondary" :disabled="loading" @click="loadItems">
            {{ loading ? '加载中...' : '刷新' }}
          </button>
        </div>
      </div>

      <div class="flex-1 overflow-y-auto px-7 py-5">
        <ReadNotice v-if="errors[subTab]" title="暂时无法核验这组归档" :detail="errors[subTab]" @retry="loadItems" />
        <button v-if="errors[subTab] && subTab === 'daily'" class="text-action" @click="emit('published')">查看公开日报交叉核对 →</button>
        <p v-if="loading" class="read-caption">正在核验归档…</p>

        <!-- Daily Archives -->
        <div v-if="!loading && !errors[subTab] && subTab === 'daily'" class="content-block">
          <div v-if="loading && dailyArchives.length === 0" class="text-center py-10 text-xs text-text-muted">加载中...</div>
          <div v-else-if="dailyArchives.length === 0" class="text-center py-10 text-xs text-text-dim">暂无每日归档数据</div>
          <div v-else class="overflow-x-auto">
            <table class="w-full text-xs" style="border-collapse:separate; border-spacing:0 4px;">
              <thead>
                <tr class="text-left text-text-dim text-[10px] uppercase tracking-wider font-mono">
                  <th class="px-3 pb-1">日期</th>
                  <th class="px-3 pb-1">条数</th>
                  <th class="px-3 pb-1">AHA 分</th>
                  <th class="px-3 pb-1">环比</th>
                  <th class="px-3 pb-1">90天分位</th>
                  <th class="px-3 pb-1">头号内容</th>
                  <th class="px-3 pb-1">热门标签</th>
                  <th class="px-3 pb-1">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in dailyArchives" :key="row.snapshot_date" class="bg-surface2">
                  <td class="px-3 py-2.5 font-mono font-semibold text-text whitespace-nowrap">{{ row.snapshot_date }}</td>
                  <td class="px-3 py-2.5 font-mono text-text">{{ row.item_count }}</td>
                  <td class="px-3 py-2.5 font-mono font-bold" style="color:var(--green)">{{ row.aha_score ?? '-' }}</td>
                  <td class="px-3 py-2.5 font-mono" :class="(row.aha_delta || 0) >= 0 ? 'text-green' : 'text-red'">
                    {{ row.aha_delta != null ? `${row.aha_delta > 0 ? '+' : ''}${row.aha_delta}%` : '-' }}
                  </td>
                  <td class="px-3 py-2.5 whitespace-nowrap">
                    <span :class="['card-tag', tierClass(row.percentile_tier)]">
                      {{ tierLabel(row.percentile_tier) }}
                      <template v-if="row.percentile_90d != null"> · P{{ Math.round(row.percentile_90d * 100) }}</template>
                    </span>
                  </td>
                  <td class="px-3 py-2.5 text-text max-w-[340px] truncate" :title="row.top_story_title">
                    {{ row.top_story_title || '-' }}
                    <span v-if="row.top_story_source" class="text-[10px] font-mono text-text-dim ml-1">({{ row.top_story_source }})</span>
                  </td>
                  <td class="px-3 py-2.5">
                    <div class="flex flex-wrap gap-1">
                      <span v-for="tag in (row.top_tags || [])" :key="tag" class="card-tag font-mono">{{ tag }}</span>
                    </div>
                  </td>
                  <td class="px-3 py-2.5 whitespace-nowrap">
                    <button
                      type="button"
                      class="btn-secondary"
                      style="padding:3px 10px; font-size:11px;"
                      @click="emit('openDisplayDate', row.snapshot_date)"
                    >
                      查看展示 →
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Weekly Archives -->
        <div v-else-if="!loading && !errors[subTab] && subTab === 'weekly'" class="content-block">
          <div v-if="weeklyArchives.length === 0" class="text-center py-10 text-xs text-text-dim">暂无周报归档数据</div>
          <div v-else class="overflow-x-auto">
            <table class="w-full text-xs" style="border-collapse:separate; border-spacing:0 4px;">
              <thead>
                <tr class="text-left text-text-dim text-[10px] uppercase tracking-wider font-mono">
                  <th class="px-3 pb-1">周期</th>
                  <th class="px-3 pb-1">日期范围</th>
                  <th class="px-3 pb-1">期数</th>
                  <th class="px-3 pb-1">总条数</th>
                  <th class="px-3 pb-1">均分</th>
                  <th class="px-3 pb-1">峰值</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in weeklyArchives" :key="`${row.year}-W${row.week_number}`" class="bg-surface2">
                  <td class="px-3 py-2.5 font-mono font-semibold text-text">{{ row.year }}-W{{ row.week_number }}</td>
                  <td class="px-3 py-2.5 font-mono text-text-muted">{{ row.start_date }} ~ {{ row.end_date }}</td>
                  <td class="px-3 py-2.5 font-mono">{{ row.edition_count }}</td>
                  <td class="px-3 py-2.5 font-mono">{{ row.item_count }}</td>
                  <td class="px-3 py-2.5 font-mono" style="color:var(--green)">{{ row.avg_aha_score }}</td>
                  <td class="px-3 py-2.5 font-mono text-text-muted">{{ row.peak_aha_score }} ({{ row.peak_date || '-' }})</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Monthly Archives -->
        <div v-else-if="!loading && !errors[subTab] && subTab === 'monthly'" class="flex flex-col gap-3">
          <div v-if="monthlyArchives.length === 0" class="content-block text-center py-10 text-xs text-text-dim">暂无月报归档数据</div>
          <div v-for="row in monthlyArchives" :key="row.month" class="content-block">
            <div class="flex items-center justify-between gap-4 mb-2">
              <div class="flex items-center gap-2">
                <span class="text-base font-bold font-mono text-text">{{ String(row.month || '').slice(0, 7) }}</span>
                <span class="card-tag font-mono">{{ row.edition_count }} 期</span>
                <span class="card-tag font-mono">{{ row.item_count }} 条</span>
                <span class="card-tag tag-done font-mono">均分 {{ row.avg_aha_score }}</span>
              </div>
            </div>
            <div v-if="row.summary" class="text-sm text-text-muted whitespace-pre-wrap">{{ row.summary }}</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
