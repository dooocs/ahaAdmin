<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { useSupabase } from '@/composables/useSupabase'
import { useToast } from '@/composables/useToast'
import ModalWrapper from '@/components/ModalWrapper.vue'

const { supabase } = useSupabase()
const { showToast } = useToast()

const subTab = ref('params')
const loading = reactive({ pipelineParams: false, displayMetrics: false })

const pipelineParams = ref<any[]>([])
const displayMetricsConfigs = ref<any[]>([])

const ppModal = reactive({ show: false, isNew: true, valueStr: '', form: { key: '', value: null as any, description: '' } })
const dmModal = reactive({ show: false, isNew: true, metricsJson: '[]', jsonError: '', form: { id: null as any, content_type: '', metrics: [] as any[] } })
async function loadPipelineParams() {
  loading.pipelineParams = true
  try { const { data, error } = await supabase.value.from('pipeline_params').select('*').order('key'); if (error) throw error; pipelineParams.value = (data || []).filter(p => !['scraper_timeout','link_check_max_workers','fetch_content_max_workers','fetch_content_timeout','fetch_window_hours'].includes(p.key)) }
  catch (e: any) { showToast(e.message) } finally { loading.pipelineParams = false }
}

async function loadDisplayMetrics() {
  loading.displayMetrics = true
  try { const { data, error } = await supabase.value.from('display_metrics_configs').select('*').order('content_type'); if (error) throw error; displayMetricsConfigs.value = data || [] }
  catch (e: any) { showToast(e.message) } finally { loading.displayMetrics = false }
}

const parameterNames: Record<string, [string, string]> = {
  coarse_filter_min_aha: ['粗排 AHA 下限', ''], enrich_enabled: ['内容增厚', ''],
  enrich_max_workers: ['增厚并发上限', ' 个'], enrich_timeout: ['增厚超时', ' 秒'],
  process_max_workers: ['加工并发上限', ' 个'],
}

function createPP() { ppModal.isNew = true; ppModal.form = { key: '', value: null, description: '' }; ppModal.valueStr = ''; ppModal.show = true }
function editPP(pp: any) { ppModal.isNew = false; ppModal.form = { ...pp }; ppModal.valueStr = JSON.stringify(pp.value); ppModal.show = true }
async function savePP() {
  let value; try { value = JSON.parse(ppModal.valueStr) } catch { value = ppModal.valueStr }
  const payload = { key: ppModal.form.key, value, description: ppModal.form.description }
  try {
    if (ppModal.isNew) { const { error } = await supabase.value.from('pipeline_params').insert([payload]); if (error) throw error; showToast('参数已创建') }
    else { const { error } = await supabase.value.from('pipeline_params').update({ value, description: payload.description }).eq('key', payload.key); if (error) throw error; showToast('参数已更新') }
    ppModal.show = false; await loadPipelineParams()
  } catch (e: any) { showToast(e.message) }
}
async function deletePP(pp: any) {
  if (!confirm(`确定要删除参数 "${pp.key}" 吗？`)) return
  try { const { error } = await supabase.value.from('pipeline_params').delete().eq('key', pp.key); if (error) throw error; showToast('已删除'); await loadPipelineParams() } catch (e: any) { showToast(e.message) }
}

function createDM() { dmModal.isNew = true; dmModal.form = { id: null, content_type: '', metrics: [] }; dmModal.metricsJson = '[\n  { "label": "", "key": "", "format": "number" }\n]'; dmModal.jsonError = ''; dmModal.show = true }
function editDM(dm: any) { dmModal.isNew = false; dmModal.form = { ...dm }; dmModal.metricsJson = JSON.stringify(dm.metrics || [], null, 2); dmModal.jsonError = ''; dmModal.show = true }
async function saveDM() {
  let metrics; try { metrics = JSON.parse(dmModal.metricsJson); dmModal.jsonError = '' } catch (e: any) { dmModal.jsonError = 'JSON 格式错误: ' + e.message; return }
  const payload = { content_type: dmModal.form.content_type, metrics }
  try {
    if (dmModal.isNew) { const { error } = await supabase.value.from('display_metrics_configs').insert([payload]); if (error) throw error; showToast('已创建') }
    else { const { error } = await supabase.value.from('display_metrics_configs').update(payload).eq('id', dmModal.form.id); if (error) throw error; showToast('已更新') }
    dmModal.show = false; await loadDisplayMetrics()
  } catch (e: any) { showToast(e.message) }
}
async function deleteDM(dm: any) {
  if (!confirm(`确定要删除 "${dm.content_type}" 的展示指标吗？`)) return
  try { const { error } = await supabase.value.from('display_metrics_configs').delete().eq('id', dm.id); if (error) throw error; showToast('已删除'); await loadDisplayMetrics() } catch (e: any) { showToast(e.message) }
}

function formatValue(val: any): string {
  if (val === null || val === undefined) return '-'
  if (typeof val === 'object') return JSON.stringify(val)
  return String(val)
}

function isNumeric(val: any): boolean {
  return typeof val === 'number' || (typeof val === 'string' && !isNaN(Number(val)))
}

const emit = defineEmits<{ navigate: [tab: string] }>()

async function loadItems() { await Promise.all([loadPipelineParams(), loadDisplayMetrics()]) }
defineExpose({ loadItems })
onMounted(loadItems)
</script>

<template>
  <div class="page active">
    <div class="flex flex-col h-full w-full bg-dark-bg overflow-hidden">
      <div class="ss-header">
        <div>
          <h2 class="text-xl font-extrabold text-text tracking-tight">系统设置</h2>
          <p class="text-xs text-text-dim mt-1 font-mono">日报加工参数与展示指标</p>
        </div>
        <div class="ss-tab-bar">
          <div :class="['ss-tab', subTab === 'params' ? 'active' : '']" @click="subTab = 'params'">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            全局参数
            <span class="ss-tab-badge">{{ pipelineParams.length }}</span>
          </div>
          <div :class="['ss-tab', subTab === 'metrics' ? 'active' : '']" @click="subTab = 'metrics'">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
            展示指标
            <span class="ss-tab-badge">{{ displayMetricsConfigs.length }}</span>
          </div>
          <div class="ss-tab" @click="emit('navigate', 'octp-configs')">Octopus 采集设置 →</div>
        </div>
      </div>

      <div class="flex-1 overflow-y-auto p-6">
        <!-- Pipeline Params -->
        <div v-if="subTab === 'params'">
          <div class="ss-section-bar">
            <div class="ss-section-info">
              <span class="ss-section-title">全局参数</span>
              <span class="ss-section-count">{{ pipelineParams.length }} 项</span>
            </div>
            <button class="btn-new" @click="createPP">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              新增参数
            </button>
          </div>
          <div v-if="loading.pipelineParams" class="flex items-center justify-center py-16"><div class="dot-flashing"></div></div>
          <div v-else class="ss-param-grid">
            <div v-for="pp in pipelineParams" :key="pp.key" class="ss-param-card">
              <div class="ss-param-top">
                <div><div class="ss-param-name">{{ parameterNames[pp.key]?.[0] || pp.key }}</div><code v-if="parameterNames[pp.key]" class="ss-param-code">{{ pp.key }}</code></div>
                <div class="ss-param-actions">
                  <button class="ss-act-btn" @click="editPP(pp)">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                  </button>
                  <button class="ss-act-btn ss-act-danger" @click="deletePP(pp)">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                  </button>
                </div>
              </div>
              <div :class="['ss-param-value', isNumeric(pp.value) ? 'ss-param-numeric' : '']">
                {{ typeof pp.value === 'boolean' ? (pp.value ? '已启用' : '已停用') : formatValue(pp.value) }}{{ parameterNames[pp.key]?.[1] }}
              </div>
              <div v-if="pp.description" class="ss-param-desc">{{ pp.description }}</div>
              <div class="ss-param-time">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                {{ pp.updated_at ? new Date(pp.updated_at).toLocaleString('zh-CN') : '-' }}
              </div>
            </div>
          </div>
        </div>

        <!-- Display Metrics -->
        <div v-if="subTab === 'metrics'">
          <div class="ss-section-bar">
            <div class="ss-section-info">
              <span class="ss-section-title">展示指标配置</span>
              <span class="ss-section-count">{{ displayMetricsConfigs.length }} 项</span>
            </div>
            <button class="btn-new" @click="createDM">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              新增
            </button>
          </div>
          <div v-if="loading.displayMetrics" class="flex items-center justify-center py-16"><div class="dot-flashing"></div></div>
          <div v-else class="ss-metrics-list">
            <div v-for="dm in displayMetricsConfigs" :key="dm.id" class="ss-metric-card">
              <div class="ss-metric-header">
                <div class="ss-metric-type">{{ dm.content_type }}</div>
                <div class="ss-metric-badge">{{ (dm.metrics || []).length }} 指标</div>
                <div style="flex:1"></div>
                <button class="ss-act-btn" @click="editDM(dm)">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                </button>
                <button class="ss-act-btn ss-act-danger" @click="deleteDM(dm)">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                </button>
              </div>
              <div class="ss-metric-items">
                <div v-for="m in (dm.metrics || [])" :key="m.key" class="ss-metric-item">
                  <div class="ss-mi-label">{{ m.label }}</div>
                  <div class="ss-mi-meta">
                    <span class="ss-mi-key">{{ m.key }}</span>
                    <span class="ss-mi-format">{{ m.format }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>

    <!-- Pipeline Param Modal -->
    <ModalWrapper :show="ppModal.show" width="440px" @close="ppModal.show = false">
      <div class="modal-title">{{ ppModal.isNew ? '新增参数' : '编辑参数' }}</div>
      <div class="modal-form">
        <div class="form-group">
          <label class="form-label">Key</label>
          <input v-model="ppModal.form.key" type="text" :disabled="!ppModal.isNew" class="form-input" style="font-family:var(--mono)" placeholder="参数键名">
        </div>
        <div class="form-group">
          <label class="form-label">Value (JSON)</label>
          <input v-model="ppModal.valueStr" type="text" class="form-input" style="font-family:var(--mono)">
        </div>
        <div class="form-group">
          <label class="form-label">描述</label>
          <input v-model="ppModal.form.description" type="text" class="form-input" placeholder="可选的说明文字">
        </div>
      </div>
      <div class="modal-footer">
        <button @click="ppModal.show = false" class="btn-secondary">取消</button>
        <button @click="savePP" class="btn-primary">{{ ppModal.isNew ? '创建' : '保存' }}</button>
      </div>
    </ModalWrapper>

    <!-- Display Metric Modal -->
    <ModalWrapper :show="dmModal.show" width="520px" @close="dmModal.show = false">
      <div class="modal-title">{{ dmModal.isNew ? '新增展示指标' : '编辑展示指标' }}</div>
      <div class="modal-form">
        <div class="form-group">
          <label class="form-label">Content Type</label>
          <input v-model="dmModal.form.content_type" type="text" class="form-input" placeholder="如 article">
        </div>
        <div class="form-group">
          <label class="form-label">Metrics (JSON Array)</label>
          <textarea v-model="dmModal.metricsJson" rows="8" class="form-textarea"></textarea>
          <div v-if="dmModal.jsonError" class="form-error">{{ dmModal.jsonError }}</div>
        </div>
      </div>
      <div class="modal-footer">
        <button @click="dmModal.show = false" class="btn-secondary">取消</button>
        <button @click="saveDM" class="btn-primary">{{ dmModal.isNew ? '创建' : '保存' }}</button>
      </div>
    </ModalWrapper>

  </div>
</template>

<style scoped>
.ss-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 16px 28px; border-bottom: 1px solid var(--border); background: var(--surface);
}
.ss-tab-bar {
  display: flex; gap: 4px; background: var(--surface2); padding: 3px; border-radius: 10px; border: 1px solid var(--border);
}
.ss-tab {
  display: flex; align-items: center; gap: 6px;
  padding: 7px 14px; font-size: 12px; font-weight: 600;
  color: var(--text-muted); border-radius: 7px; cursor: pointer; transition: all 0.15s;
}
.ss-tab:hover { color: var(--text); background: var(--surface3); }
.ss-tab.active { color: var(--text); background: var(--surface3); box-shadow: 0 2px 8px rgba(0,0,0,0.2); }
.ss-tab-badge {
  font-size: 10px; font-family: var(--mono); color: var(--text-dim);
  background: var(--surface3); padding: 1px 5px; border-radius: 10px;
}
.ss-tab.active .ss-tab-badge { background: var(--surface2); }

.ss-section-bar {
  display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px;
}
.ss-section-info { display: flex; align-items: center; gap: 8px; }
.ss-section-title { font-size: 14px; font-weight: 700; color: var(--text); }
.ss-section-count { font-size: 11px; font-family: var(--mono); color: var(--text-dim); background: var(--surface2); border: 1px solid var(--border); padding: 2px 8px; border-radius: 10px; }

/* Pipeline Params */
.ss-param-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px;
}
.ss-param-card {
  background: var(--surface); border: 1px solid var(--border);
  border-radius: 12px; padding: 16px 18px; transition: all 0.2s;
  display: flex; flex-direction: column; gap: 8px;
}
.ss-param-card:hover { border-color: var(--border-bright); box-shadow: 0 4px 16px rgba(0,0,0,0.15); }

.ss-param-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ss-param-key {
  font-size: 13px; font-weight: 700; color: var(--accent-bright); font-family: var(--mono);
  background: var(--accent-glow); padding: 2px 8px; border-radius: 6px;
}
.ss-param-actions { display: flex; gap: 4px; }

.ss-param-value {
  font-size: 13px; font-family: var(--mono); color: var(--text);
  background: var(--bg); border: 1px solid var(--border); border-radius: 8px;
  padding: 8px 12px; word-break: break-all;
}
.ss-param-numeric { font-size: 22px; font-weight: 800; font-family: system-ui, -apple-system, sans-serif; text-align: center; }
.ss-param-desc { font-size: 11px; color: var(--text-muted); line-height: 1.5; }
.ss-param-time {
  display: flex; align-items: center; gap: 4px;
  font-size: 10px; color: var(--text-dim); font-family: var(--mono);
}

.ss-act-btn {
  width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;
  background: var(--surface2); border: 1px solid var(--border); border-radius: 6px;
  cursor: pointer; color: var(--text-muted); transition: all 0.15s;
}
.ss-act-btn:hover { border-color: var(--border-bright); color: var(--text); background: var(--surface3); }
.ss-act-danger:hover { border-color: rgba(232, 88, 88, 0.3); color: var(--red); background: var(--red-glow); }

/* Display Metrics */
.ss-metrics-list { display: flex; flex-direction: column; gap: 12px; }
.ss-metric-card {
  background: var(--surface); border: 1px solid var(--border);
  border-radius: 12px; overflow: hidden; transition: all 0.2s;
}
.ss-metric-card:hover { border-color: var(--border-bright); box-shadow: 0 4px 16px rgba(0,0,0,0.15); }
.ss-metric-header {
  display: flex; align-items: center; gap: 10px;
  padding: 14px 18px; border-bottom: 1px solid var(--border);
}
.ss-metric-type { font-size: 14px; font-weight: 700; color: var(--text); font-family: var(--mono); }
.ss-metric-badge {
  font-size: 10px; font-family: var(--mono); color: var(--accent-bright);
  background: var(--accent-glow); border: 1px solid rgba(124, 106, 247, 0.2);
  padding: 2px 8px; border-radius: 10px;
}
.ss-metric-items {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 1px;
  background: var(--border);
}
.ss-metric-item {
  background: var(--surface); padding: 12px 18px;
  display: flex; flex-direction: column; gap: 4px;
}
.ss-mi-label { font-size: 13px; font-weight: 600; color: var(--text); }
.ss-mi-meta { display: flex; align-items: center; gap: 8px; }
.ss-mi-key { font-size: 10px; font-family: var(--mono); color: var(--text-dim); }
.ss-mi-format {
  font-size: 9px; font-family: var(--mono); color: var(--text-dim);
  background: var(--surface2); padding: 1px 5px; border-radius: 4px; border: 1px solid var(--border);
}

</style>
