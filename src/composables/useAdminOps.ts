import type { SupabaseClient } from '@supabase/supabase-js'

export interface OpsRunItem {
  id: number
  repo: string
  workflow_name: string
  display_title: string
  status: string
  conclusion: string | null
  event: string
  head_branch: string
  head_sha: string
  created_at: string
  updated_at: string
  html_url: string
  actor: string
}

export interface AuditLogRow {
  id: string
  actor_id: string
  actor_email?: string | null
  action: string
  target_repo: string
  target_workflow?: string | null
  payload: Record<string, any>
  status: 'ok' | 'error'
  response_summary?: string | null
  created_at: string
}

export interface OpsFieldSpec {
  key: string
  label: string
  type: 'text' | 'date' | 'boolean' | 'number' | 'select'
  placeholder?: string
  defaultValue: any
  options?: { value: string; label: string }[]
}

export interface OpsTaskCard {
  id: string
  group: 'octopus' | 'sync' | 'site'
  label: string
  workflow: string
  repo: string
  description: string
  dangerous?: boolean
  fields: OpsFieldSpec[]
}

export const OPS_TASK_CARDS: OpsTaskCard[] = [
  {
    id: 'octopus.daily_sources',
    group: 'octopus',
    label: '每日采集 (Daily Sources)',
    workflow: 'daily_sources.yml',
    repo: 'dooocs/octopus',
    description: '执行 Octopus 每日定时采集批次，写入共享观察表供日报订阅消费。',
    fields: [
      { key: 'write', label: '写入 Supabase', type: 'boolean', defaultValue: true },
    ],
  },
  {
    id: 'octopus.feed_collect',
    group: 'octopus',
    label: '动态采集与翻译 (Feed Collect)',
    workflow: 'feed_collect.yml',
    repo: 'dooocs/octopus',
    description: '增量拉取 X 动态并执行过滤、翻译与媒体转存。',
    fields: [
      { key: 'write_supabase', label: '写入并推进游标', type: 'boolean', defaultValue: true },
      { key: 'include_disabled', label: '包含停用配置 (试跑)', type: 'boolean', defaultValue: false },
    ],
  },
  {
    id: 'octopus.global_scrape',
    group: 'octopus',
    label: '按渠道单跑 / 补采 (Global Scrape)',
    workflow: 'global_scrape.yml',
    repo: 'dooocs/octopus',
    description: '可指定单个或多个 sub_source_type 与日期定向采集。',
    fields: [
      { key: 'snapshot_date', label: '采集日期（留空为今天）', type: 'date', defaultValue: '' },
      { key: 'only', label: '限定渠道（逗号分隔）', type: 'text', placeholder: '如 hackernews,github_trending', defaultValue: '' },
      { key: 'write_supabase', label: '写入 Supabase', type: 'boolean', defaultValue: true },
    ],
  },
  {
    id: 'sync.check_input',
    group: 'sync',
    label: '只读核对日报输入 (Check Input)',
    workflow: 'daily.yml',
    repo: 'dooocs/ahaIndexSync',
    description: '只读检查 Octopus 当日批次与 sync_daily_sources 订阅，不写入业务表。',
    fields: [
      { key: 'override_date', label: '指定日期（留空为今天）', type: 'date', defaultValue: '' },
    ],
  },
  {
    id: 'sync.run_test',
    group: 'sync',
    label: '日报试跑 (Run TEST)',
    workflow: 'test.yml',
    repo: 'dooocs/ahaIndexSync',
    description: '读取线上真实素材跑完加工/增厚/精排，写入 _test 表，不影响线上日报。',
    fields: [
      { key: 'override_date', label: '指定日期（留空为今天）', type: 'date', defaultValue: '' },
    ],
  },
  {
    id: 'sync.run_prod',
    group: 'sync',
    label: '日报正式跑批与发布 (Run PROD)',
    workflow: 'daily.yml',
    repo: 'dooocs/ahaIndexSync',
    description: '写入正式表、归档 daily_archives 并在校验通过后自动触发官网构建发布。',
    dangerous: true,
    fields: [
      { key: 'override_date', label: '回补日期（留空为今天）', type: 'date', defaultValue: '' },
    ],
  },
  {
    id: 'site.build_deploy',
    group: 'site',
    label: '官网增量构建发布 (Build & Deploy)',
    workflow: 'build-deploy.yml',
    repo: 'dooocs/ahaIndex2',
    description: '构建最新日报与核心页面并上传 OSS / 刷新 CDN。',
    fields: [
      { key: 'backfill', label: '可选回补（missing 或日期列表）', type: 'text', placeholder: '留空 / missing / 2026-12-06', defaultValue: '' },
    ],
  },
  {
    id: 'site.feed_deploy',
    group: 'site',
    label: '动态页发布 (Feed Deploy)',
    workflow: 'feed-deploy.yml',
    repo: 'dooocs/ahaIndex2',
    description: '仅构建并刷新 /feed 动态页与静态资源。',
    fields: [],
  },
  {
    id: 'site.people_avatars',
    group: 'site',
    label: '人物头像同步 (People Avatars)',
    workflow: 'people-avatars.yml',
    repo: 'dooocs/ahaIndex2',
    description: '拉取未手动锁定的人物头像并转存 OSS（不会覆盖手工上传头像）。',
    fields: [
      { key: 'dry_run', label: 'Dry Run（仅预览）', type: 'boolean', defaultValue: false },
    ],
  },
  {
    id: 'site.full_build',
    group: 'site',
    label: '官网全量重构建 (Full Build)',
    workflow: 'full-build.yml',
    repo: 'dooocs/ahaIndex2',
    description: '全量重建历史所有期数与页面，耗时较长，通常用于模板改版后。',
    dangerous: true,
    fields: [
      {
        key: 'cleanup',
        label: 'OSS 冗余清理策略',
        type: 'select',
        defaultValue: 'dry-run',
        options: [
          { value: 'dry-run', label: 'dry-run（仅列出）' },
          { value: 'none', label: 'none（不检查）' },
          { value: 'delete', label: 'delete（删除旧对象）' },
        ],
      },
    ],
  },
]

async function invokeAdminOps(
  supabase: SupabaseClient,
  supabaseUrl: string,
  anonKey: string,
  payload: Record<string, unknown>,
) {
  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession()
  if (sessionErr || !sessionData.session?.access_token) {
    throw new Error('请先登录后再执行运维操作')
  }

  const endpoint = `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/admin-ops`
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
      Authorization: `Bearer ${sessionData.session.access_token}`,
    },
    body: JSON.stringify(payload),
  })

  const text = await res.text().catch(() => '')
  let parsed: any = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = null
  }

  if (!res.ok) {
    const code = parsed?.error || `HTTP_${res.status}`
    const detail = parsed?.detail ? ` (${parsed.detail})` : ''
    const err = new Error(`${code}${detail}`) as Error & { status?: number; code?: string }
    err.status = res.status
    err.code = code
    throw err
  }
  return parsed
}

export async function fetchOpsRuns(
  supabase: SupabaseClient,
  supabaseUrl: string,
  anonKey: string,
  perRepo = 8,
): Promise<{ runs: OpsRunItem[]; errors: Record<string, string> }> {
  return invokeAdminOps(supabase, supabaseUrl, anonKey, { action: 'runs', per_repo: perRepo })
}

export async function dispatchOpsTask(
  supabase: SupabaseClient,
  supabaseUrl: string,
  anonKey: string,
  task: string,
  inputs: Record<string, unknown>,
) {
  return invokeAdminOps(supabase, supabaseUrl, anonKey, { action: 'dispatch', task, inputs })
}

export async function cancelOpsRun(
  supabase: SupabaseClient,
  supabaseUrl: string,
  anonKey: string,
  repo: string,
  runId: number,
) {
  return invokeAdminOps(supabase, supabaseUrl, anonKey, { action: 'cancel', repo, run_id: runId })
}

export async function listAuditLogs(supabase: SupabaseClient, limit = 30): Promise<AuditLogRow[]> {
  const { data, error } = await supabase
    .from('admin_audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data || []) as AuditLogRow[]
}
