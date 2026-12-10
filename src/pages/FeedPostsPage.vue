<script setup lang="ts">
import ReadNotice from "@/components/ReadNotice.vue"
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useSupabase } from '@/composables/useSupabase'
import EmptyState from '@/components/EmptyState.vue'

interface FeedPostRow {
  id: string
  raw_item_ids?: string[]
  author: string
  display_name?: string | null
  avatar_url?: string | null
  published_at: string
  updated_at: string
  url: string
  text_original: string
  text_zh: string
  media?: any[]
  content_hash?: string
  prompt_version?: number
  filter_version?: number | null
}

interface FeedHiddenRow {
  id: string
  author: string
  url: string
  published_at: string
  text_original: string
  reason: string
  content_hash?: string
  filter_version?: number
  updated_date?: string
}

const { supabase } = useSupabase()

const mode = ref<'published' | 'hidden'>('published')
const posts = shallowRef<FeedPostRow[]>([])
const hiddenPosts = shallowRef<FeedHiddenRow[]>([])
const selectedPost = shallowRef<FeedPostRow | null>(null)
const selectedHidden = shallowRef<FeedHiddenRow | null>(null)
const authorFilter = ref('')
const reasonFilter = ref('')
const search = ref('')
const loading = ref(false)
const errors = ref({ published: '', hidden: '' })

const authors = computed(() => {
  const list = mode.value === 'published' ? posts.value : hiddenPosts.value
  const counts = new Map<string, number>()
  for (const row of list) {
    counts.set(row.author, (counts.get(row.author) || 0) + 1)
  }
  return Array.from(counts.entries())
    .map(([author, count]) => ({ author, count }))
    .sort((a, b) => b.count - a.count || a.author.localeCompare(b.author))
})

const hiddenReasons = computed(() => {
  const counts = new Map<string, number>()
  for (const row of hiddenPosts.value) {
    counts.set(row.reason, (counts.get(row.reason) || 0) + 1)
  }
  return Array.from(counts.entries())
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count)
})

const filteredPosts = computed(() => {
  const q = search.value.trim().toLowerCase()
  return posts.value.filter((p) => {
    if (authorFilter.value && p.author !== authorFilter.value) return false
    if (!q) return true
    return [p.author, p.display_name, p.text_zh, p.text_original, p.id]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(q)
  })
})

const filteredHidden = computed(() => {
  const q = search.value.trim().toLowerCase()
  return hiddenPosts.value.filter((p) => {
    if (authorFilter.value && p.author !== authorFilter.value) return false
    if (reasonFilter.value && p.reason !== reasonFilter.value) return false
    if (!q) return true
    return [p.author, p.reason, p.text_original, p.id]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(q)
  })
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

function previewText(text?: string | null, maxLen = 130) {
  const clean = (text || '').replace(/\s+/g, ' ').trim()
  if (!clean) return '（无正文）'
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen)}...`
}

function mediaPosterUrl(m: any): string {
  if (!m) return ''
  if (typeof m === 'string') return m
  return m.oss_url || m.url || m.src || ''
}

function mediaVideoUrl(m: any): string {
  if (!m || typeof m !== 'object') return ''
  if (typeof m.video_url === 'string' && m.video_url) return m.video_url
  const direct = mediaPosterUrl(m)
  if (/\.(mp4|webm|mov)(\?|$)/i.test(direct)) return direct
  return ''
}

function mediaLinkUrl(m: any): string {
  return mediaVideoUrl(m) || mediaPosterUrl(m)
}

function isVideoMedia(m: any): boolean {
  const type = typeof m === 'object' ? String(m?.type || '').toLowerCase() : ''
  return Boolean(mediaVideoUrl(m)) || type.includes('video') || type.includes('gif')
}

async function loadItems() {
  loading.value = true
  errors.value = { published: '', hidden: '' }
  try {
    const [pubRes, hidRes] = await Promise.all([
      supabase.value.from('proc_feed_posts').select('*').order('published_at', { ascending: false }).limit(200),
      supabase.value.from('proc_feed_hidden').select('*').order('published_at', { ascending: false }).limit(200),
    ])
    errors.value = { published: pubRes.error?.message || '', hidden: hidRes.error?.message || '' }
    posts.value = (pubRes.data || []) as FeedPostRow[]
    hiddenPosts.value = (hidRes.data || []) as FeedHiddenRow[]
    selectedPost.value = posts.value.find(row => row.id === selectedPost.value?.id) || posts.value[0] || null
    selectedHidden.value = hiddenPosts.value.find(row => row.id === selectedHidden.value?.id) || hiddenPosts.value[0] || null
  } catch (e: any) {
    const message = e?.message || String(e)
    errors.value = { published: message, hidden: message }
  } finally {
    loading.value = false
  }
}

function switchMode(next: 'published' | 'hidden') {
  mode.value = next
  authorFilter.value = ''
  reasonFilter.value = ''
}

defineExpose({ loadItems })
onMounted(loadItems)
</script>

<template>
  <div class="page active">
    <div class="two-pane">
      <!-- Left: list -->
      <div class="list-pane" style="width:420px; min-width:420px;">
        <div class="list-pane-header">
          <div>
            <div class="list-pane-title">动态流内容</div>
            <div class="text-[11px] font-mono text-text-dim mt-0.5">
              已发布 {{ loading || errors.published ? '—' : posts.length }} · 已过滤 {{ loading || errors.hidden ? '—' : hiddenPosts.length }}
            </div>
          </div>
          <button class="btn-secondary" style="padding:5px 10px; font-size:12px;" :disabled="loading" @click="loadItems">
            {{ loading ? '加载中...' : '刷新' }}
          </button>
        </div>

        <div class="px-3 py-2 border-b border-border flex flex-col gap-2">
          <div class="flex gap-1.5">
            <button
              type="button"
              class="flex-1 text-xs font-semibold py-1.5 px-2 rounded-md cursor-pointer transition-colors"
              :style="mode === 'published' ? 'background:var(--green-glow); color:var(--green);' : 'color:var(--text-muted);'"
              @click="switchMode('published')"
            >
              已发布 ({{ loading || errors.published ? '—' : posts.length }})
            </button>
            <button
              type="button"
              class="flex-1 text-xs font-semibold py-1.5 px-2 rounded-md cursor-pointer transition-colors"
              :style="mode === 'hidden' ? 'background:var(--orange-glow); color:var(--orange);' : 'color:var(--text-muted);'"
              @click="switchMode('hidden')"
            >
              被过滤 ({{ loading || errors.hidden ? '—' : hiddenPosts.length }})
            </button>
          </div>

          <div class="flex gap-2">
            <select v-model="authorFilter" class="form-select text-xs" style="padding:6px 8px; flex:1;">
              <option value="">全部博主 ({{ errors[mode] || loading ? '—' : authors.length }})</option>
              <option v-for="a in authors" :key="a.author" :value="a.author">@{{ a.author }} ({{ a.count }})</option>
            </select>
            <select v-if="mode === 'hidden'" v-model="reasonFilter" class="form-select text-xs" style="padding:6px 8px; flex:1;">
              <option value="">全部过滤原因</option>
              <option v-for="r in hiddenReasons" :key="r.reason" :value="r.reason">{{ r.reason }} ({{ r.count }})</option>
            </select>
          </div>

          <input
            v-model="search"
            type="text"
            class="form-input text-xs"
            style="padding:6px 10px;"
            placeholder="搜索博主、中文译文或原文..."
          >
        </div>

        <div class="item-list">
          <ReadNotice v-if="errors[mode]" title="这组动态暂时无法读取" :detail="errors[mode]" @retry="loadItems" />
          <div v-else-if="loading" class="p-10 text-center text-xs text-text-muted">加载动态中...</div>

          <!-- Published list -->
          <template v-else-if="mode === 'published'">
            <div v-if="filteredPosts.length === 0" class="p-10 text-center text-xs text-text-dim">暂无匹配动态</div>
            <div
              v-for="post in filteredPosts"
              :key="post.id"
              :class="['content-card', selectedPost?.id === post.id ? 'active' : '']"
              @click="selectedPost = post"
            >
              <div class="card-top">
                <div class="card-title flex items-center gap-2">
                  <img v-if="post.avatar_url" :src="post.avatar_url" class="w-4 h-4 rounded-full object-cover flex-shrink-0" alt="">
                  <span>{{ post.display_name || `@${post.author}` }}</span>
                </div>
                <span class="card-tag font-mono">{{ post.text_zh ? '已翻译' : '原文直出' }}</span>
              </div>
              <div class="card-preview">{{ previewText(post.text_zh || post.text_original) }}</div>
              <div class="card-meta">
                <div class="meta-pill">@{{ post.author }}</div>
                <div class="meta-pill">{{ formatTime(post.published_at) }}</div>
                <div v-if="post.media?.length" class="meta-pill">媒体 {{ post.media.length }}</div>
              </div>
            </div>
          </template>

          <!-- Hidden list -->
          <template v-else>
            <div v-if="filteredHidden.length === 0" class="p-10 text-center text-xs text-text-dim">暂无被过滤动态</div>
            <div
              v-for="item in filteredHidden"
              :key="item.id"
              :class="['content-card', selectedHidden?.id === item.id ? 'active' : '']"
              @click="selectedHidden = item"
            >
              <div class="card-top">
                <div class="card-title">@{{ item.author }}</div>
                <span class="card-tag tag-fail">{{ item.reason }}</span>
              </div>
              <div class="card-preview">{{ previewText(item.text_original) }}</div>
              <div class="card-meta">
                <div class="meta-pill">{{ formatTime(item.published_at) }}</div>
                <div v-if="item.filter_version != null" class="meta-pill">filter v{{ item.filter_version }}</div>
              </div>
            </div>
          </template>
        </div>
      </div>

      <!-- Right: Published detail -->
      <div class="detail-pane" v-if="!errors[mode] && mode === 'published' && selectedPost">
        <div class="detail-topbar">
          <div class="mini-stat">博主 <span class="mini-stat-val font-mono">@{{ selectedPost.author }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">发布 <span class="mini-stat-val font-mono">{{ formatTime(selectedPost.published_at) }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">Prompt <span class="mini-stat-val font-mono">v{{ selectedPost.prompt_version ?? '-' }}</span></div>
          <div v-if="selectedPost.filter_version != null" class="divider-v"></div>
          <div v-if="selectedPost.filter_version != null" class="mini-stat">Filter <span class="mini-stat-val font-mono">v{{ selectedPost.filter_version }}</span></div>
        </div>

        <div class="detail-header">
          <div class="flex items-center gap-3 min-w-0">
            <img v-if="selectedPost.avatar_url" :src="selectedPost.avatar_url" class="w-10 h-10 rounded-full object-cover flex-shrink-0" alt="">
            <div class="min-w-0">
              <div class="detail-title">{{ selectedPost.display_name || `@${selectedPost.author}` }}</div>
              <div class="text-xs font-mono text-text-dim mt-0.5">@{{ selectedPost.author }} · {{ selectedPost.id }}</div>
            </div>
          </div>
          <div class="detail-actions">
            <a
              v-if="selectedPost.url"
              :href="selectedPost.url"
              target="_blank"
              rel="noopener noreferrer"
              class="btn-secondary"
              style="text-decoration:none;"
            >
              查看原帖 ↗
            </a>
          </div>
        </div>

        <div class="detail-body">
          <div class="content-block">
            <div class="block-label">中文译文 (text_zh)</div>
            <div v-if="selectedPost.text_zh" class="block-text text-white whitespace-pre-wrap">{{ selectedPost.text_zh }}</div>
            <div v-else class="text-xs text-text-dim">无需翻译（原文为中文或纯媒体/链接，前台直接展示原文）</div>
          </div>

          <div class="content-block">
            <div class="block-label">原文 (text_original)</div>
            <div class="block-text text-text-muted whitespace-pre-wrap">{{ selectedPost.text_original }}</div>
          </div>

          <div v-if="selectedPost.media?.length" class="content-block">
            <div class="block-label">转存媒体 ({{ selectedPost.media.length }})</div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div v-for="(m, idx) in selectedPost.media" :key="idx" class="bg-bg border border-border rounded-lg p-2.5">
                <video
                  v-if="mediaVideoUrl(m)"
                  :src="mediaVideoUrl(m)"
                  :poster="mediaPosterUrl(m) || undefined"
                  controls
                  playsinline
                  class="w-full rounded max-h-[260px] bg-black"
                />
                <div v-else-if="mediaPosterUrl(m)" class="relative">
                  <img
                    :src="mediaPosterUrl(m)"
                    class="w-full rounded max-h-[260px] object-contain bg-black"
                    alt=""
                  >
                  <span v-if="isVideoMedia(m)" class="card-tag tag-pending absolute top-2 right-2 font-mono">
                    仅封面（无视频文件）
                  </span>
                </div>
                <a
                  v-if="mediaLinkUrl(m)"
                  :href="mediaLinkUrl(m)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="block text-[10px] font-mono text-accent-bright truncate mt-1.5 hover:underline"
                >{{ mediaLinkUrl(m) }}</a>
              </div>
            </div>
          </div>

          <div v-if="selectedPost.raw_item_ids?.length" class="content-block">
            <div class="block-label">关联原始条目 ({{ selectedPost.raw_item_ids.length }})</div>
            <div class="flex flex-wrap gap-1.5">
              <span v-for="rid in selectedPost.raw_item_ids" :key="rid" class="card-tag font-mono">{{ rid }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Right: Hidden detail -->
      <div class="detail-pane" v-else-if="!errors[mode] && mode === 'hidden' && selectedHidden">
        <div class="detail-topbar">
          <div class="mini-stat">博主 <span class="mini-stat-val font-mono">@{{ selectedHidden.author }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">过滤原因 <span class="mini-stat-val" style="color:var(--red)">{{ selectedHidden.reason }}</span></div>
          <div class="divider-v"></div>
          <div class="mini-stat">发布 <span class="mini-stat-val font-mono">{{ formatTime(selectedHidden.published_at) }}</span></div>
        </div>

        <div class="detail-header">
          <div>
            <div class="detail-title-row">
              <div class="detail-title">@{{ selectedHidden.author }}</div>
              <span class="card-tag tag-fail">{{ selectedHidden.reason }}</span>
            </div>
            <div class="text-xs font-mono text-text-dim mt-1">{{ selectedHidden.id }}</div>
          </div>
          <div class="detail-actions">
            <a
              v-if="selectedHidden.url"
              :href="selectedHidden.url"
              target="_blank"
              rel="noopener noreferrer"
              class="btn-secondary"
              style="text-decoration:none;"
            >
              查看原帖 ↗
            </a>
          </div>
        </div>

        <div class="detail-body">
          <div class="content-block">
            <div class="block-label">被过滤原文 (text_original)</div>
            <div class="block-text whitespace-pre-wrap">{{ selectedHidden.text_original }}</div>
          </div>
        </div>
      </div>

      <EmptyState v-else :title="errors[mode] ? '动态详情暂不可用' : '选择一条动态查看详情'" :subtitle="errors[mode] ? '重新读取列表后可查看内容。' : '支持查看已发布翻译动态与被过滤器拦截的动态'" />
    </div>
  </div>
</template>
