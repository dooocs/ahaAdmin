<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useSupabase } from '@/composables/useSupabase'
import { useToast } from '@/composables/useToast'
import EmptyState from '@/components/EmptyState.vue'

const { supabase, authUser } = useSupabase()
const { showToast } = useToast()

const candidates = ref<any[]>([])
const selected = ref<any>(null)
const loading = ref(false)
const actionBusy = ref(false)
const search = ref('')
const statusFilter = ref('pending')
const typeFilter = ref('all')
const mergeSearch = ref('')
const mergeTarget = ref<any>(null)
const reviewNote = ref('')

const approvalForm = reactive({
  slug: '',
  type: '',
  display_name: '',
  definition: '',
  homepage_url: '',
  section_slug: '',
  curation_priority: 0,
})

const statuses = ['all', 'pending', 'needs_more_evidence', 'approved', 'merged', 'rejected']
const statusMeta: Record<string, { label: string; className: string }> = {
  all: { label: '全部', className: 'scn-status-all' },
  pending: { label: '待审核', className: 'scn-status-pending' },
  needs_more_evidence: { label: '补证据', className: 'scn-status-evidence' },
  approved: { label: '已通过', className: 'scn-status-approved' },
  merged: { label: '已合并', className: 'scn-status-merged' },
  rejected: { label: '已拒绝', className: 'scn-status-rejected' },
}

const typeOptions = computed(() => {
  const types = new Set(candidates.value.map(c => c.proposed_type).filter(Boolean))
  return Array.from(types).sort()
})

const counts = computed(() => {
  const base: Record<string, number> = { all: candidates.value.length }
  for (const c of candidates.value) {
    base[c.status] = (base[c.status] || 0) + 1
  }
  return base
})

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return candidates.value.filter(c => {
    if (statusFilter.value !== 'all' && c.status !== statusFilter.value) return false
    if (typeFilter.value !== 'all' && c.proposed_type !== typeFilter.value) return false
    if (!q) return true
    return [
      c.display_name,
      c.proposed_slug,
      c.proposed_type,
      c.candidate_key,
      c.definition,
      c.reason,
    ].some(v => String(v || '').toLowerCase().includes(q))
  })
})

async function loadItems() {
  loading.value = true
  try {
    const { data, error } = await supabase.value
      .from('subject_candidates')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300)
    if (error) throw error
    candidates.value = data || []
    if (selected.value) {
      selected.value = candidates.value.find(c => c.id === selected.value.id) || null
    }
    if (!selected.value && filtered.value.length > 0) {
      selected.value = filtered.value[0]
    }
  } catch (e: any) {
    showToast(e.message)
  } finally {
    loading.value = false
  }
}

watch(selected, c => {
  if (!c) return
  approvalForm.slug = c.proposed_slug || ''
  approvalForm.type = c.proposed_type || ''
  approvalForm.display_name = c.display_name || ''
  approvalForm.definition = c.definition || ''
  approvalForm.homepage_url = c.homepage_url || ''
  approvalForm.section_slug = normalizeSection(c.proposed_type)
  approvalForm.curation_priority = 0
  reviewNote.value = c.review_note || ''
  mergeSearch.value = c.matched_subject_id || c.proposed_slug || ''
  mergeTarget.value = null
})

watch(filtered, list => {
  if (!selected.value || !list.some(c => c.id === selected.value.id)) {
    selected.value = list[0] || null
  }
})

function selectCandidate(c: any) {
  selected.value = c
}

function statusLabel(status: string) {
  return statusMeta[status]?.label || status
}

function statusClass(status: string) {
  return statusMeta[status]?.className || 'scn-status-all'
}

function confidenceText(value: any) {
  if (value === null || value === undefined) return '-'
  const n = Number(value)
  if (Number.isNaN(n)) return '-'
  return `${Math.round(n * 100)}%`
}

function sourceCount(c: any) {
  return Array.isArray(c.source_item_ids) ? c.source_item_ids.length : 0
}

function formatTime(t: string) {
  if (!t) return '-'
  return new Date(t).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function jsonText(value: any) {
  if (value === null || value === undefined) return '{}'
  try {
    return JSON.stringify(value, null, 2)
  } catch (_) {
    return String(value)
  }
}

function normalizeSection(type: string) {
  return (type || 'other').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'other'
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function safeObject(value: any) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function safeArray(value: any) {
  return Array.isArray(value) ? value.filter(v => typeof v === 'string' && v.trim()) : []
}

async function updateCandidate(patch: Record<string, any>, toastMessage: string) {
  if (!selected.value?.id) return
  actionBusy.value = true
  try {
    const payload = {
      ...patch,
      reviewed_by: authUser.value?.id || null,
      reviewed_at: new Date().toISOString(),
      review_note: reviewNote.value || null,
    }
    const { error } = await supabase.value
      .from('subject_candidates')
      .update(payload)
      .eq('id', selected.value.id)
    if (error) throw error
    showToast(toastMessage)
    await loadItems()
  } catch (e: any) {
    showToast(e.message)
  } finally {
    actionBusy.value = false
  }
}

async function markNeedsEvidence() {
  await updateCandidate({ status: 'needs_more_evidence' }, '已退回补充证据')
}

async function rejectCandidate() {
  if (!selected.value) return
  if (!confirm(`确定拒绝 "${selected.value.display_name}" 吗？`)) return
  await updateCandidate({ status: 'rejected' }, '已拒绝候选')
}

async function approveAsSubject() {
  if (!selected.value) return
  const slug = approvalForm.slug.trim()
  const type = approvalForm.type.trim()
  const displayName = approvalForm.display_name.trim()
  if (!slug || !type || !displayName) {
    showToast('slug、type、展示名称不能为空')
    return
  }

  actionBusy.value = true
  try {
    const metadata = {
      ...safeObject(selected.value.metadata),
      subject_candidate_id: selected.value.id,
      candidate_key: selected.value.candidate_key,
    }
    const subjectPayload = {
      slug,
      type,
      display_name: displayName,
      aliases: safeArray(selected.value.aliases),
      description: approvalForm.definition || selected.value.definition || null,
      definition: approvalForm.definition || null,
      homepage_url: approvalForm.homepage_url || null,
      metadata,
      status: 'active',
      directory_visible: true,
      section_slug: approvalForm.section_slug || normalizeSection(type),
      curation_priority: Number(approvalForm.curation_priority) || 0,
      created_by: 'approved_candidate',
    }
    const { data: subject, error: subjectError } = await supabase.value
      .from('subjects')
      .upsert(subjectPayload, { onConflict: 'slug' })
      .select('id, slug, type, display_name')
      .single()
    if (subjectError) throw subjectError

    const { error: candidateError } = await supabase.value
      .from('subject_candidates')
      .update({
        status: 'approved',
        matched_subject_id: subject.id,
        approved_subject_id: subject.id,
        reviewed_by: authUser.value?.id || null,
        reviewed_at: new Date().toISOString(),
        review_note: reviewNote.value || 'approved as directory subject',
      })
      .eq('id', selected.value.id)
    if (candidateError) throw candidateError

    showToast('候选已通过并进入前台目录')
    await loadItems()
  } catch (e: any) {
    showToast(e.message)
  } finally {
    actionBusy.value = false
  }
}

async function lookupMergeTarget() {
  const key = mergeSearch.value.trim()
  if (!key) {
    showToast('请输入已有 subject 的 slug、UUID 或展示名称')
    return
  }
  mergeTarget.value = null
  actionBusy.value = true
  try {
    let data: any[] | null = null
    if (isUuid(key)) {
      const res = await supabase.value
        .from('subjects')
        .select('id, slug, type, display_name, directory_visible, section_slug, definition, homepage_url')
        .eq('id', key)
        .limit(1)
      if (res.error) throw res.error
      data = res.data
    } else {
      const bySlug = await supabase.value
        .from('subjects')
        .select('id, slug, type, display_name, directory_visible, section_slug, definition, homepage_url')
        .eq('slug', key)
        .limit(1)
      if (bySlug.error) throw bySlug.error
      data = bySlug.data
      if (!data?.length) {
        const byName = await supabase.value
          .from('subjects')
          .select('id, slug, type, display_name, directory_visible, section_slug, definition, homepage_url')
          .eq('display_name', key)
          .limit(1)
        if (byName.error) throw byName.error
        data = byName.data
      }
    }
    mergeTarget.value = data?.[0] || null
    showToast(mergeTarget.value ? '已找到可合并 subject' : '未找到匹配 subject')
  } catch (e: any) {
    showToast(e.message)
  } finally {
    actionBusy.value = false
  }
}

async function mergeIntoSubject() {
  if (!selected.value || !mergeTarget.value) {
    showToast('请先查找并确认合并目标')
    return
  }
  actionBusy.value = true
  try {
    const subjectPatch: Record<string, any> = {
      status: 'active',
      directory_visible: true,
      section_slug: approvalForm.section_slug || mergeTarget.value.section_slug || normalizeSection(mergeTarget.value.type),
      curation_priority: Number(approvalForm.curation_priority) || 0,
    }
    if (approvalForm.definition && !mergeTarget.value.definition) subjectPatch.definition = approvalForm.definition
    if (approvalForm.homepage_url && !mergeTarget.value.homepage_url) subjectPatch.homepage_url = approvalForm.homepage_url

    const { error: subjectError } = await supabase.value
      .from('subjects')
      .update(subjectPatch)
      .eq('id', mergeTarget.value.id)
    if (subjectError) throw subjectError

    const { error: candidateError } = await supabase.value
      .from('subject_candidates')
      .update({
        status: 'merged',
        matched_subject_id: mergeTarget.value.id,
        approved_subject_id: mergeTarget.value.id,
        reviewed_by: authUser.value?.id || null,
        reviewed_at: new Date().toISOString(),
        review_note: reviewNote.value || `merged into ${mergeTarget.value.slug}`,
      })
      .eq('id', selected.value.id)
    if (candidateError) throw candidateError

    showToast('候选已合并到已有 subject')
    await loadItems()
  } catch (e: any) {
    showToast(e.message)
  } finally {
    actionBusy.value = false
  }
}

defineExpose({ loadItems })
onMounted(loadItems)
</script>

<template>
  <div class="page active">
    <div class="scn-shell">
      <div class="scn-header">
        <div>
          <h2 class="text-xl font-extrabold text-text tracking-tight">Subject 候选审核</h2>
          <p class="text-xs text-text-dim mt-1 font-mono">subject_candidates -> subjects directory</p>
        </div>
        <button class="btn-secondary" @click="loadItems" :disabled="loading">
          刷新
        </button>
      </div>

      <div class="scn-stats">
        <div v-for="s in ['all', 'pending', 'needs_more_evidence', 'approved', 'merged', 'rejected']" :key="s" class="scn-stat">
          <span :class="['scn-status-dot', statusClass(s)]"></span>
          <span class="scn-stat-label">{{ statusLabel(s) }}</span>
          <span class="scn-stat-num">{{ counts[s] || 0 }}</span>
        </div>
      </div>

      <div class="scn-toolbar">
        <div class="scn-search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input v-model="search" type="text" placeholder="搜索名称、slug、reason..." class="scn-search-input">
        </div>
        <div class="scn-filters">
          <button
            v-for="s in statuses"
            :key="s"
            :class="['scn-filter', statusFilter === s ? 'active' : '']"
            @click="statusFilter = s"
          >
            {{ statusLabel(s) }}
            <span>{{ counts[s] || 0 }}</span>
          </button>
        </div>
        <select v-model="typeFilter" class="scn-type-select">
          <option value="all">全部类型</option>
          <option v-for="t in typeOptions" :key="t" :value="t">{{ t }}</option>
        </select>
      </div>

      <div class="scn-body">
        <div class="scn-list">
          <div v-if="loading" class="scn-loading"><div class="dot-flashing"></div></div>
          <div v-else-if="filtered.length === 0" class="scn-list-empty">
            <div class="text-sm font-bold">暂无候选</div>
            <div class="text-xs mt-1 opacity-50">等待 pipeline 写入 subject_candidates</div>
          </div>
          <template v-else>
            <button
              v-for="c in filtered"
              :key="c.id"
              :class="['scn-candidate', selected?.id === c.id ? 'active' : '']"
              @click="selectCandidate(c)"
            >
              <div class="scn-candidate-top">
                <div class="scn-candidate-title">{{ c.display_name }}</div>
                <span :class="['scn-status-badge', statusClass(c.status)]">{{ statusLabel(c.status) }}</span>
              </div>
              <div class="scn-candidate-slug">{{ c.proposed_slug }}</div>
              <div class="scn-candidate-meta">
                <span>{{ c.proposed_type }}</span>
                <span>{{ confidenceText(c.confidence) }}</span>
                <span>{{ sourceCount(c) }} evidence</span>
                <span>{{ formatTime(c.created_at) }}</span>
              </div>
            </button>
          </template>
        </div>

        <div v-if="selected" class="scn-detail">
          <div class="scn-detail-topbar">
            <span :class="['scn-status-badge', statusClass(selected.status)]">{{ statusLabel(selected.status) }}</span>
            <span class="scn-top-pill">{{ selected.proposed_type }}</span>
            <span class="scn-top-pill">confidence {{ confidenceText(selected.confidence) }}</span>
            <span class="scn-top-pill">{{ sourceCount(selected) }} source items</span>
            <span class="scn-top-pill">{{ formatTime(selected.created_at) }}</span>
          </div>

          <div class="scn-detail-main">
            <div class="scn-detail-title-row">
              <div>
                <div class="scn-detail-title">{{ selected.display_name }}</div>
                <div class="scn-detail-sub">{{ selected.candidate_key }}</div>
              </div>
              <div class="scn-action-row">
                <button class="btn-green" :disabled="actionBusy" @click="approveAsSubject">通过</button>
                <button class="btn-secondary" :disabled="actionBusy" @click="markNeedsEvidence">补证据</button>
                <button class="btn-danger" :disabled="actionBusy" @click="rejectCandidate">拒绝</button>
              </div>
            </div>

            <div class="scn-grid">
              <div class="content-block scn-block">
                <div class="block-label">Promote as subject</div>
                <div class="scn-form-grid">
                  <label>
                    <span>展示名称</span>
                    <input v-model="approvalForm.display_name" class="form-input" type="text">
                  </label>
                  <label>
                    <span>Slug</span>
                    <input v-model="approvalForm.slug" class="form-input scn-mono" type="text">
                  </label>
                  <label>
                    <span>Type</span>
                    <input v-model="approvalForm.type" class="form-input scn-mono" type="text">
                  </label>
                  <label>
                    <span>目录分组</span>
                    <input v-model="approvalForm.section_slug" class="form-input scn-mono" type="text">
                  </label>
                  <label>
                    <span>排序权重</span>
                    <input v-model.number="approvalForm.curation_priority" class="form-input" type="number">
                  </label>
                  <label>
                    <span>Homepage</span>
                    <input v-model="approvalForm.homepage_url" class="form-input scn-mono" type="url">
                  </label>
                </div>
                <label class="scn-field">
                  <span>定义</span>
                  <textarea v-model="approvalForm.definition" class="form-textarea" rows="3"></textarea>
                </label>
                <label class="scn-field">
                  <span>Review note</span>
                  <textarea v-model="reviewNote" class="form-textarea" rows="2"></textarea>
                </label>
              </div>

              <div class="content-block scn-block">
                <div class="block-label">Merge existing subject</div>
                <div class="scn-merge-row">
                  <input v-model="mergeSearch" class="form-input scn-mono" type="text" placeholder="输入 subject slug / UUID / 展示名称">
                  <button class="btn-secondary" :disabled="actionBusy" @click="lookupMergeTarget">查找</button>
                </div>
                <div v-if="mergeTarget" class="scn-merge-target">
                  <div class="scn-merge-title">{{ mergeTarget.display_name }}</div>
                  <div class="scn-merge-sub">{{ mergeTarget.slug }} · {{ mergeTarget.type }}</div>
                  <div class="scn-merge-sub">directory_visible={{ mergeTarget.directory_visible ? 'true' : 'false' }}</div>
                  <button class="btn-primary" :disabled="actionBusy" @click="mergeIntoSubject">合并到这个 subject</button>
                </div>
                <div v-else class="scn-hint">用于候选实际指向已有 subject 的情况，例如不同 slug、别名或重复抽取。</div>
              </div>
            </div>

            <div class="content-block scn-block">
              <div class="block-label">Candidate evidence</div>
              <div class="scn-evidence-head">
                <div>
                  <div class="scn-evidence-title">{{ selected.reason || selected.definition || '无 reason' }}</div>
                  <div class="scn-evidence-sub">source_item_ids: {{ sourceCount(selected) }}</div>
                </div>
                <span class="scn-top-pill">proposed_by {{ selected.proposed_by || '-' }}</span>
              </div>
              <div v-if="selected.source_item_ids?.length" class="scn-source-list">
                <span v-for="id in selected.source_item_ids" :key="id" class="scn-source-id">{{ id }}</span>
              </div>
              <pre class="scn-json">{{ jsonText(selected.evidence) }}</pre>
            </div>

            <div class="content-block scn-block">
              <div class="block-label">Raw candidate payload</div>
              <pre class="scn-json">{{ jsonText(selected) }}</pre>
            </div>
          </div>
        </div>

        <EmptyState v-else title="选择一条候选">
          <template #icon>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2v4"/><path d="M12 18v4"/><path d="m4.93 4.93 2.83 2.83"/><path d="m16.24 16.24 2.83 2.83"/><path d="M2 12h4"/><path d="M18 12h4"/><path d="m4.93 19.07 2.83-2.83"/><path d="m16.24 7.76 2.83-2.83"/></svg>
          </template>
        </EmptyState>
      </div>
    </div>
  </div>
</template>

<style scoped>
.scn-shell {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background: var(--bg);
  overflow: hidden;
}

.scn-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 28px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
}

.scn-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px 24px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
}

.scn-stat {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface2);
}

.scn-stat-label {
  font-size: 11px;
  color: var(--text-muted);
}

.scn-stat-num {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--text);
}

.scn-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--text-dim);
  flex-shrink: 0;
}

.scn-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 24px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
}

.scn-search {
  position: relative;
  width: 260px;
  flex-shrink: 0;
}

.scn-search svg {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-dim);
}

.scn-search-input {
  width: 100%;
  height: 34px;
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text);
  font-size: 12px;
  padding: 0 12px 0 32px;
  outline: none;
}

.scn-search-input:focus {
  border-color: var(--accent);
}

.scn-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  flex: 1;
}

.scn-filter {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--surface2);
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.scn-filter span {
  font-family: var(--mono);
  font-size: 10px;
  opacity: 0.7;
}

.scn-filter.active {
  color: var(--accent-bright);
  border-color: var(--accent);
  background: var(--accent-glow);
}

.scn-type-select {
  width: 140px;
  height: 34px;
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text);
  font-size: 12px;
  padding: 0 10px;
}

.scn-body {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.scn-list {
  width: 360px;
  min-width: 320px;
  border-right: 1px solid var(--border);
  background: var(--surface);
  overflow-y: auto;
  padding: 12px;
}

.scn-loading,
.scn-list-empty {
  min-height: 240px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: var(--text-dim);
}

.scn-candidate {
  width: 100%;
  text-align: left;
  padding: 13px 14px;
  margin-bottom: 8px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface2);
  color: var(--text);
  cursor: pointer;
  transition: border 0.15s, background 0.15s;
}

.scn-candidate:hover {
  border-color: var(--border-bright);
}

.scn-candidate.active {
  border-color: var(--accent);
  background: var(--accent-glow);
}

.scn-candidate-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.scn-candidate-title {
  min-width: 0;
  font-size: 13px;
  font-weight: 800;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.scn-candidate-slug {
  margin-top: 5px;
  font-family: var(--mono);
  font-size: 10px;
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.scn-candidate-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 8px;
  font-family: var(--mono);
  font-size: 10px;
  color: var(--text-dim);
}

.scn-status-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid var(--border);
  font-family: var(--mono);
  font-size: 10px;
  white-space: nowrap;
}

.scn-status-pending {
  color: var(--orange);
  border-color: rgba(245, 166, 35, 0.3);
  background: var(--orange-glow);
}

.scn-status-evidence {
  color: var(--blue);
  border-color: rgba(78, 168, 232, 0.28);
  background: rgba(78, 168, 232, 0.1);
}

.scn-status-approved,
.scn-status-merged {
  color: var(--green);
  border-color: rgba(62, 207, 142, 0.28);
  background: var(--green-glow);
}

.scn-status-rejected {
  color: var(--red);
  border-color: rgba(232, 88, 88, 0.28);
  background: var(--red-glow);
}

.scn-status-all {
  color: var(--text-muted);
  border-color: var(--border);
  background: var(--surface2);
}

.scn-status-dot.scn-status-all,
.scn-status-dot.scn-status-pending,
.scn-status-dot.scn-status-evidence,
.scn-status-dot.scn-status-approved,
.scn-status-dot.scn-status-merged,
.scn-status-dot.scn-status-rejected {
  border: none;
}

.scn-status-dot.scn-status-pending { background: var(--orange); }
.scn-status-dot.scn-status-evidence { background: var(--blue); }
.scn-status-dot.scn-status-approved { background: var(--green); }
.scn-status-dot.scn-status-merged { background: var(--green); }
.scn-status-dot.scn-status-rejected { background: var(--red); }

.scn-detail {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  background: var(--bg);
}

.scn-detail-topbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 18px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  overflow-x: auto;
}

.scn-top-pill {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  padding: 0 8px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface2);
  color: var(--text-muted);
  font-family: var(--mono);
  font-size: 10px;
  white-space: nowrap;
}

.scn-detail-main {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
}

.scn-detail-title-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 16px;
}

.scn-detail-title {
  font-size: 22px;
  font-weight: 900;
  letter-spacing: 0;
  color: var(--text);
}

.scn-detail-sub {
  margin-top: 4px;
  font-family: var(--mono);
  font-size: 11px;
  color: var(--text-muted);
}

.scn-action-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.scn-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(300px, 0.7fr);
  gap: 16px;
  align-items: start;
}

.scn-block {
  border-radius: 10px;
  margin-bottom: 16px;
}

.scn-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.scn-form-grid label,
.scn-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.scn-form-grid span,
.scn-field span {
  font-size: 11px;
  color: var(--text-muted);
  font-weight: 600;
}

.scn-field {
  margin-top: 12px;
}

.scn-mono {
  font-family: var(--mono);
  font-size: 12px;
}

.scn-merge-row {
  display: flex;
  gap: 8px;
}

.scn-merge-row .form-input {
  min-width: 0;
}

.scn-merge-target {
  margin-top: 12px;
  padding: 12px;
  border: 1px solid rgba(62, 207, 142, 0.25);
  border-radius: 10px;
  background: var(--green-glow);
}

.scn-merge-title {
  font-weight: 800;
  color: var(--text);
  margin-bottom: 4px;
}

.scn-merge-sub,
.scn-hint {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.6;
}

.scn-merge-target .btn-primary {
  margin-top: 12px;
}

.scn-evidence-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.scn-evidence-title {
  font-size: 13px;
  color: var(--text);
  font-weight: 700;
  line-height: 1.6;
}

.scn-evidence-sub {
  margin-top: 3px;
  font-family: var(--mono);
  font-size: 10px;
  color: var(--text-dim);
}

.scn-source-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}

.scn-source-id {
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 4px 7px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface2);
  color: var(--text-muted);
  font-family: var(--mono);
  font-size: 10px;
}

.scn-json {
  max-height: 420px;
  overflow: auto;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  color: var(--text-muted);
  font-family: var(--mono);
  font-size: 11px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
}

@media (max-width: 1100px) {
  .scn-body {
    flex-direction: column;
  }

  .scn-list {
    width: 100%;
    max-height: 280px;
    border-right: none;
    border-bottom: 1px solid var(--border);
  }

  .scn-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .scn-toolbar,
  .scn-detail-title-row {
    flex-direction: column;
    align-items: stretch;
  }

  .scn-search,
  .scn-type-select {
    width: 100%;
  }

  .scn-form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
