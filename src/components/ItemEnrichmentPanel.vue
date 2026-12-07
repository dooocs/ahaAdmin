<script setup lang="ts">
import { computed } from 'vue'

export interface EnrichmentRow {
  enrichment_type: string
  enricher_name?: string
  data?: Record<string, any> | null
}

const props = defineProps<{
  rows?: EnrichmentRow[]
  fallbackEnrichment?: Record<string, any> | null
  loading?: boolean
}>()

const byType = computed(() => {
  const map: Record<string, Record<string, any>> = {}
  for (const row of props.rows || []) {
    if (row?.enrichment_type && row.data) {
      map[row.enrichment_type] = row.data
    }
  }
  return map
})

const commentsData = computed(() => {
  if (byType.value.comments) return byType.value.comments
  const fb = props.fallbackEnrichment
  if (!fb) return null
  if (fb.sentiment || fb.core_debate || fb.comment_count || fb.top_insights?.length || fb.alternatives?.length) {
    return {
      sentiment: fb.sentiment,
      comment_count: fb.comment_count,
      core_debate: fb.core_debate,
      top_insights: fb.top_insights,
      top_comments_raw: fb.top_comments_raw,
      alternatives: fb.alternatives,
    }
  }
  return null
})

const ecosystemData = computed(() => {
  if (byType.value.ecosystem) return byType.value.ecosystem
  const fb = props.fallbackEnrichment
  if (!fb) return null
  if (fb.maturity || fb.ecosystem_position || fb.unique_value || fb.competitors?.length) {
    return {
      maturity: fb.maturity,
      ecosystem_position: fb.ecosystem_position,
      unique_value: fb.unique_value,
      competitors: fb.competitors,
    }
  }
  return null
})

const webData = computed(() => {
  if (byType.value.web_context) return byType.value.web_context
  const fb = props.fallbackEnrichment
  if (!fb) return null
  if (fb.related_articles?.length || fb.key_discussions?.length) {
    return {
      related_articles: fb.related_articles,
      key_discussions: fb.key_discussions,
    }
  }
  return null
})

const hasAny = computed(() => Boolean(commentsData.value || ecosystemData.value || webData.value))

function sentimentLabel(sentiment?: string) {
  if (sentiment === 'positive') return '正面为主'
  if (sentiment === 'mixed') return '意见分歧'
  if (sentiment === 'negative') return '负面居多'
  return sentiment || '-'
}

function sentimentClass(sentiment?: string) {
  if (sentiment === 'positive') return 'tag-done'
  if (sentiment === 'negative') return 'tag-fail'
  return 'tag-pending'
}
</script>

<template>
  <div class="content-block">
    <div class="flex items-center justify-between mb-3">
      <div class="block-label" style="margin-bottom:0">二层内容增厚 (item_enrichments)</div>
      <span v-if="loading" class="text-[11px] font-mono text-text-dim">加载中...</span>
    </div>

    <div v-if="!loading && !hasAny" class="text-xs text-text-dim py-2">
      当前条目暂无增厚数据（HN 评论 / GitHub 生态 / Web 搜索）
    </div>

    <div v-else class="flex flex-col gap-3">
      <!-- HN Comments -->
      <div v-if="commentsData" class="bg-bg border border-border rounded-xl p-4">
        <div class="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
          <div class="flex items-center gap-2">
            <span class="text-xs font-bold text-text">HN 社区反馈</span>
            <span v-if="commentsData.sentiment" :class="['card-tag', sentimentClass(commentsData.sentiment)]">
              {{ sentimentLabel(commentsData.sentiment) }}
            </span>
            <span v-if="commentsData.llm_skipped" class="card-tag">LLM 跳过</span>
          </div>
          <span v-if="commentsData.comment_count != null" class="text-[11px] font-mono text-text-dim">
            共 {{ commentsData.comment_count }} 条评论
          </span>
        </div>

        <div v-if="commentsData.core_debate" class="text-sm text-text mb-2.5">
          <span class="text-text-muted text-xs font-mono mr-1.5">核心争论:</span>{{ commentsData.core_debate }}
        </div>

        <div v-if="commentsData.top_insights?.length" class="mb-2.5">
          <div class="text-[10px] font-mono uppercase text-text-dim mb-1">高价值观点</div>
          <ul class="flex flex-col gap-1.5">
            <li v-for="(ins, idx) in commentsData.top_insights" :key="idx" class="text-xs text-text-muted">
              • {{ typeof ins === 'string' ? ins : ins.point }}
              <span v-if="typeof ins === 'object' && ins?.author" class="font-mono text-text-dim"> — @{{ ins.author }}</span>
            </li>
          </ul>
        </div>

        <div v-if="commentsData.alternatives?.length" class="flex items-center gap-1.5 flex-wrap mt-2">
          <span class="text-[10px] font-mono uppercase text-text-dim">替代方案:</span>
          <span v-for="alt in commentsData.alternatives" :key="alt" class="card-tag font-mono">{{ alt }}</span>
        </div>

        <div v-if="commentsData.valuable_links?.length" class="mt-2">
          <div class="text-[10px] font-mono uppercase text-text-dim mb-1">引用链接</div>
          <div class="flex flex-col gap-1">
            <a
              v-for="link in commentsData.valuable_links"
              :key="link"
              :href="link"
              target="_blank"
              rel="noopener noreferrer"
              class="text-xs font-mono text-accent-bright truncate hover:underline"
            >{{ link }}</a>
          </div>
        </div>
      </div>

      <!-- GitHub Ecosystem -->
      <div v-if="ecosystemData" class="bg-bg border border-border rounded-xl p-4">
        <div class="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
          <div class="flex items-center gap-2">
            <span class="text-xs font-bold text-text">GitHub 开源生态</span>
            <span v-if="ecosystemData.maturity" class="card-tag font-mono">{{ ecosystemData.maturity }}</span>
            <span v-if="ecosystemData.llm_skipped" class="card-tag">LLM 跳过</span>
          </div>
          <span v-if="ecosystemData.repo_full_name" class="text-[11px] font-mono text-text-dim">
            {{ ecosystemData.repo_full_name }}
          </span>
        </div>

        <div v-if="ecosystemData.ecosystem_position" class="text-sm text-text mb-1.5">
          <span class="text-text-muted text-xs font-mono mr-1.5">生态定位:</span>{{ ecosystemData.ecosystem_position }}
        </div>
        <div v-if="ecosystemData.unique_value" class="text-xs text-text-muted mb-2.5">
          <span class="text-text-dim font-mono mr-1.5">独特价值:</span>{{ ecosystemData.unique_value }}
        </div>

        <div v-if="ecosystemData.competitors?.length">
          <div class="text-[10px] font-mono uppercase text-text-dim mb-1.5">同赛道竞品</div>
          <div class="flex flex-col gap-1.5">
            <div
              v-for="(comp, idx) in ecosystemData.competitors"
              :key="idx"
              class="text-xs bg-surface2 px-3 py-2 rounded-lg flex items-start justify-between gap-3"
            >
              <div class="min-w-0">
                <span class="font-mono font-semibold text-text">{{ comp.name }}</span>
                <span v-if="comp.comparison" class="text-text-muted ml-2">{{ comp.comparison }}</span>
              </div>
              <span v-if="comp.stars != null" class="font-mono text-text-dim flex-shrink-0">⭐ {{ comp.stars }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Web Search Context -->
      <div v-if="webData" class="bg-bg border border-border rounded-xl p-4">
        <div class="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
          <span class="text-xs font-bold text-text">Web 延伸阅读</span>
          <span v-if="webData.search_query" class="text-[11px] font-mono text-text-dim truncate max-w-[320px]">
            query: {{ webData.search_query }}
          </span>
        </div>

        <div v-if="webData.related_articles?.length" class="mb-2.5">
          <div class="text-[10px] font-mono uppercase text-text-dim mb-1.5">相关文章</div>
          <div class="flex flex-col gap-2">
            <div v-for="(art, idx) in webData.related_articles" :key="idx" class="text-xs">
              <a
                v-if="art.url"
                :href="art.url"
                target="_blank"
                rel="noopener noreferrer"
                class="font-semibold text-accent-bright hover:underline"
              >{{ art.title || art.url }} ↗</a>
              <span v-else class="font-semibold text-text">{{ art.title }}</span>
              <p v-if="art.snippet" class="text-text-muted mt-0.5">{{ art.snippet }}</p>
            </div>
          </div>
        </div>

        <div v-if="webData.key_discussions?.length">
          <div class="text-[10px] font-mono uppercase text-text-dim mb-1.5">外部讨论</div>
          <div class="flex flex-col gap-1.5">
            <div v-for="(disc, idx) in webData.key_discussions" :key="idx" class="text-xs text-text-muted">
              <span v-if="disc.source" class="card-tag font-mono mr-1.5">{{ disc.source }}</span>
              <span>{{ disc.summary }}</span>
              <a
                v-if="disc.url"
                :href="disc.url"
                target="_blank"
                rel="noopener noreferrer"
                class="text-accent-bright font-mono ml-1.5 hover:underline"
              >链接 ↗</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
