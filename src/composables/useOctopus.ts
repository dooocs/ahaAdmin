import type { SupabaseClient } from '@supabase/supabase-js'
import specs from '@/generated/octopus_scraper_specs.json'
import type {
  ItemTypeRow,
  JsonValue,
  PipelineReferences,
  PipelineRow,
  PipelineRunRow,
  RawItemSnapshotRow,
  ScraperChannel,
  ScraperConfigDraft,
  ScraperConfigRow,
  ScraperLogDateSummaryRow,
  ScraperLogRow,
} from '@/types/octopus'

type GeneratedSpec = {
  scraper: string
  label: string
  group: string
  default_source_type: string
  default_item_type: string
  input_schema_version: number
  input_schema: Record<string, JsonValue>
  default_input: Record<string, JsonValue>
  required_secrets: string[]
  supported_enrichers: string[]
  description: string
}

export const octopusChannels: ScraperChannel[] = (specs as unknown as GeneratedSpec[]).map((spec) => ({
  type: spec.scraper,
  label: spec.label,
  group: spec.group,
  sourceType: spec.default_source_type,
  itemType: spec.default_item_type,
  description: spec.description,
  defaultInput: spec.default_input,
  inputSchemaVersion: spec.input_schema_version,
  inputSchema: spec.input_schema,
  requiredSecrets: spec.required_secrets,
  supportedEnrichers: spec.supported_enrichers,
  hint: '{ source, fetch, filters, enrich }',
}))

export function getOctopusChannel(type: string) {
  return octopusChannels.find((channel) => channel.type === type)
}

export function validateFourPartInput(value: Record<string, JsonValue>): string {
  const keys = Object.keys(value).sort()
  const expected = ['enrich', 'fetch', 'filters', 'source']
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index])) {
    return 'Input 必须只包含 source、fetch、filters、enrich 四个一级 key'
  }
  for (const key of ['source', 'fetch', 'filters']) {
    const section = value[key]
    if (!section || typeof section !== 'object' || Array.isArray(section)) {
      return `${key} 必须是 JSON object`
    }
  }
  if (!Array.isArray(value.enrich)) {
    return 'enrich 必须是 JSON array'
  }
  return ''
}

export function validateArticleContext(value: unknown): string {
  if (!value || Array.isArray(value) || typeof value !== 'object') {
    return '正文采集选项必须是 JSON object'
  }
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (key === 'skip_domains' && Array.isArray(val) && val.every((d) => typeof d === 'string')) continue
    if (['full_text', 'archive_images', 'check_links', 'web_search'].includes(key) && typeof val === 'boolean') continue
    return `无法识别的采集选项或值：${key}`
  }
  return ''
}

export async function listOctopusScraperConfigs(supabase: SupabaseClient): Promise<ScraperConfigRow[]> {
  const { data, error } = await supabase
    .from('octp_scraper_configs')
    .select('*')
    .is('archived_at', null)
    .order('priority', { ascending: true })
    .order('name', { ascending: true })
  if (error) throw error
  return (data || []) as ScraperConfigRow[]
}

export async function listOctopusItemTypes(supabase: SupabaseClient): Promise<ItemTypeRow[]> {
  const { data, error } = await supabase
    .from('octp_item_types')
    .select('item_type, name, description')
    .order('item_type', { ascending: true })
  if (error) throw error
  return (data || []) as ItemTypeRow[]
}

export async function saveOctopusScraperConfig(supabase: SupabaseClient, draft: ScraperConfigDraft): Promise<void> {
  const payload = {
    name: draft.name,
    scraper: draft.scraper,
    enabled: draft.enabled,
    collection_schedule: draft.collection_schedule || null,
    article_context: draft.article_context || {},
    priority: draft.priority,
    source_type: draft.source_type,
    sub_source_type: draft.sub_source_type,
    item_type: draft.item_type,
    input_schema_version: draft.input_schema_version,
    input: draft.input,
  }
  if (draft.id === undefined) {
    const { error } = await supabase.from('octp_scraper_configs').insert([payload])
    if (error) throw error
    return
  }
  const { error } = await supabase.from('octp_scraper_configs').update(payload).eq('id', draft.id)
  if (error) throw error
}

export async function setOctopusScraperConfigEnabled(
  supabase: SupabaseClient,
  id: string | number,
  enabled: boolean,
): Promise<void> {
  const { error } = await supabase.from('octp_scraper_configs').update({ enabled }).eq('id', id)
  if (error) throw error
}

export async function archiveOctopusScraperConfig(supabase: SupabaseClient, id: string | number): Promise<void> {
  const { error } = await supabase
    .from('octp_scraper_configs')
    .update({ enabled: false, archived_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw error
}

export async function listOctopusPipelines(supabase: SupabaseClient): Promise<PipelineRow[]> {
  const { data, error } = await supabase
    .from('octp_pipelines')
    .select('*, octp_pipeline_sources(scraper_config_id)')
    .order('name', { ascending: true })
  if (error?.code === '42501') {
    const base = await supabase.from('octp_pipelines').select('*').order('name', { ascending: true })
    if (base.error) throw base.error
    return (base.data || []).map(row => ({ ...row, octp_pipeline_sources: undefined })) as PipelineRow[]
  }
  if (error) throw error
  return (data || []) as PipelineRow[]
}

export async function listOctopusPipelineRuns(
  supabase: SupabaseClient,
  pipelineId: string,
  limit = 10,
): Promise<PipelineRunRow[]> {
  const { data, error } = await supabase
    .from('octp_pipeline_runs')
    .select('*')
    .eq('pipeline_id', pipelineId)
    .order('started_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data || []) as PipelineRunRow[]
}

export async function setOctopusPipelineEnabled(
  supabase: SupabaseClient,
  id: string,
  enabled: boolean,
): Promise<void> {
  const { error } = await supabase.from('octp_pipelines').update({ enabled }).eq('id', id)
  if (error) throw error
}

export function getPipelineReferences(pipelines: PipelineRow[]): PipelineReferences {
  const refs: PipelineReferences = new Map()
  for (const pipeline of pipelines) {
    if (pipeline.kind === 'aha_daily_handoff') continue
    for (const source of pipeline.octp_pipeline_sources || []) {
      const list = refs.get(source.scraper_config_id) || []
      list.push({ id: pipeline.id, name: pipeline.name })
      refs.set(source.scraper_config_id, list)
    }
  }
  return refs
}

export async function listOctopusLogDateSummaries(supabase: SupabaseClient): Promise<ScraperLogDateSummaryRow[]> {
  const { data, error } = await supabase
    .from('octp_scrape_tasks')
    .select('snapshot_date, status, created_date')
    .order('snapshot_date', { ascending: false })
    .order('created_date', { ascending: false })
    .limit(1000)
  if (error) throw error
  return (data || []) as ScraperLogDateSummaryRow[]
}

export async function listOctopusLogsByDate(
  supabase: SupabaseClient,
  snapshotDate: string,
): Promise<ScraperLogRow[]> {
  if (!snapshotDate) return []
  const { data, error } = await supabase
    .from('octp_scrape_tasks')
    .select('*, run:octp_scrape_runs(id, trigger_ref, summary)')
    .eq('snapshot_date', snapshotDate)
    .order('created_date', { ascending: false })
    .limit(200)
  if (error?.code === '42501') {
    const tasks = await supabase.from('octp_scrape_tasks').select('*').eq('snapshot_date', snapshotDate)
      .order('created_date', { ascending: false }).limit(200)
    if (tasks.error) throw tasks.error
    return (tasks.data || []) as ScraperLogRow[]
  }
  if (error) throw error
  return ((data || []) as any[]).map((row) => {
    const runSummary = (row.run?.summary && typeof row.run.summary === 'object') ? row.run.summary : {}
    const existingResult = (row.result && typeof row.result === 'object') ? row.result : {}
    const mergedResult = {
      ...existingResult,
      ...(runSummary.github_run_url ? { github_run_url: runSummary.github_run_url } : {}),
    }
    return {
      ...row,
      github_run_id: row.github_run_id || runSummary.github_run_id || row.run?.trigger_ref || null,
      result: mergedResult,
    } as ScraperLogRow
  })
}

export async function listOctopusObservations(
  supabase: SupabaseClient,
  requestedDate: string,
  signal?: AbortSignal,
): Promise<{ date: string; rows: RawItemSnapshotRow[] }> {
  let date = requestedDate
  if (!date) {
    let query = supabase
      .from('octp_raw_item_observations')
      .select('snapshot_date')
      .order('snapshot_date', { ascending: false })
      .limit(1)
    if (signal) query = query.abortSignal(signal)
    const { data, error } = await query.maybeSingle()
    if (error) throw error
    date = data?.snapshot_date || ''
  }

  const rows: RawItemSnapshotRow[] = []
  if (!date) return { date, rows }

  let afterId = ''
  let afterSource = ''
  const limit = 100
  while (true) {
    let rpcQuery = supabase.rpc('octp_read_observations', {
      p_sources: null,
      p_date: date,
      p_since: null,
      p_ids: null,
      p_after_id: afterId,
      p_after_source: afterSource,
      p_limit: limit,
    })
    if (signal) rpcQuery = rpcQuery.abortSignal(signal)
    const { data, error } = await rpcQuery
    if (error) throw error
    if (!Array.isArray(data)) throw new Error('读取采集记录时收到无效结果')
    const page = data as RawItemSnapshotRow[]
    rows.push(...page)
    if (page.length < limit) return { date, rows }
    const last = page[page.length - 1]
    afterId = last.id
    afterSource = last.sub_source_type
  }
}
