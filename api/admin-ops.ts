type EnvGetter = (name: string) => string | undefined

type OpsTaskId =
  | 'octopus.daily_sources'
  | 'octopus.feed_collect'
  | 'octopus.global_scrape'
  | 'octopus.feed_media_backfill'
  | 'sync.check_input'
  | 'sync.run_test'
  | 'sync.run_prod'
  | 'site.build_deploy'
  | 'site.feed_deploy'
  | 'site.people_avatars'
  | 'site.full_build'

interface OpsTaskSpec {
  repo: 'dooocs/octopus' | 'dooocs/ahaIndexSync' | 'dooocs/ahaIndex2'
  workflow: string
  ref: string
  validateInputs: (raw: Record<string, unknown>) => Record<string, string>
}

const ALLOWED_REPOS = [
  'dooocs/octopus',
  'dooocs/ahaIndexSync',
  'dooocs/ahaIndex2',
] as const

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const SLUG_LIST_RE = /^[a-z0-9_,-]{1,300}$/i
const DATE_LIST_RE = /^\d{4}-\d{2}-\d{2}(,\d{4}-\d{2}-\d{2}){0,15}$/
const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

function asBoolStr(val: unknown, defaultValue: boolean): string {
  if (val === undefined || val === null || val === '') return defaultValue ? 'true' : 'false'
  if (typeof val === 'boolean') return val ? 'true' : 'false'
  if (val === 'true' || val === 'false') return val
  throw new Error('invalid_boolean_input')
}

function asOptionalDate(val: unknown): string {
  if (val === undefined || val === null) return ''
  if (typeof val !== 'string') throw new Error('invalid_date_input')
  const trimmed = val.trim()
  if (!trimmed) return ''
  if (!DATE_RE.test(trimmed)) throw new Error('invalid_date_input')
  return trimmed
}

const OPS_TASKS: Record<OpsTaskId, OpsTaskSpec> = {
  'octopus.daily_sources': {
    repo: 'dooocs/octopus',
    workflow: 'daily_sources.yml',
    ref: 'main',
    validateInputs: (raw) => ({
      write: asBoolStr(raw.write, true),
    }),
  },
  'octopus.feed_collect': {
    repo: 'dooocs/octopus',
    workflow: 'feed_collect.yml',
    ref: 'main',
    validateInputs: (raw) => ({
      write_supabase: asBoolStr(raw.write_supabase, true),
      include_disabled: asBoolStr(raw.include_disabled, false),
    }),
  },
  'octopus.global_scrape': {
    repo: 'dooocs/octopus',
    workflow: 'global_scrape.yml',
    ref: 'main',
    validateInputs: (raw) => {
      const onlyRaw = typeof raw.only === 'string' ? raw.only.trim() : ''
      if (onlyRaw && !SLUG_LIST_RE.test(onlyRaw)) throw new Error('invalid_only_input')
      return {
        snapshot_date: asOptionalDate(raw.snapshot_date),
        only: onlyRaw,
        write_supabase: asBoolStr(raw.write_supabase, true),
        fail_on_error: asBoolStr(raw.fail_on_error, false),
      }
    },
  },
  'octopus.feed_media_backfill': {
    repo: 'dooocs/octopus',
    workflow: 'feed_media_backfill.yml',
    ref: 'main',
    validateInputs: (raw) => {
      const n = raw.days === undefined || raw.days === '' ? 3 : Number(raw.days)
      if (!Number.isInteger(n) || n < 1 || n > 30) throw new Error('invalid_days_input')
      return {
        days: String(n),
        dry_run: asBoolStr(raw.dry_run, true),
      }
    },
  },
  'sync.check_input': {
    repo: 'dooocs/ahaIndexSync',
    workflow: 'daily.yml',
    ref: 'main',
    validateInputs: (raw) => ({
      check_input: 'true',
      override_date: asOptionalDate(raw.override_date),
    }),
  },
  'sync.run_test': {
    repo: 'dooocs/ahaIndexSync',
    workflow: 'test.yml',
    ref: 'main',
    validateInputs: (raw) => ({
      override_date: asOptionalDate(raw.override_date),
    }),
  },
  'sync.run_prod': {
    repo: 'dooocs/ahaIndexSync',
    workflow: 'daily.yml',
    ref: 'main',
    validateInputs: (raw) => ({
      check_input: 'false',
      override_date: asOptionalDate(raw.override_date),
    }),
  },
  'site.build_deploy': {
    repo: 'dooocs/ahaIndex2',
    workflow: 'build-deploy.yml',
    ref: 'main',
    validateInputs: (raw) => {
      const backfill = typeof raw.backfill === 'string' ? raw.backfill.trim() : ''
      if (backfill && backfill !== 'missing' && !DATE_LIST_RE.test(backfill)) {
        throw new Error('invalid_backfill_input')
      }
      return { backfill }
    },
  },
  'site.feed_deploy': {
    repo: 'dooocs/ahaIndex2',
    workflow: 'feed-deploy.yml',
    ref: 'main',
    validateInputs: () => ({}),
  },
  'site.people_avatars': {
    repo: 'dooocs/ahaIndex2',
    workflow: 'people-avatars.yml',
    ref: 'main',
    validateInputs: (raw) => ({
      dry_run: asBoolStr(raw.dry_run, false),
    }),
  },
  'site.full_build': {
    repo: 'dooocs/ahaIndex2',
    workflow: 'full-build.yml',
    ref: 'main',
    validateInputs: (raw) => {
      const cleanup = raw.cleanup === undefined || raw.cleanup === '' ? 'dry-run' : String(raw.cleanup)
      if (!['dry-run', 'none', 'delete'].includes(cleanup)) throw new Error('invalid_cleanup_input')
      return { cleanup }
    },
  },
}

function normalizeOriginHost(hostOrUrl?: string): string | null {
  if (!hostOrUrl) return null
  const trimmed = hostOrUrl.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed.replace(/\/+$/, '')
  }
  return `https://${trimmed.replace(/\/+$/, '')}`
}

function allowedOrigins(env: EnvGetter): Set<string> {
  const raw =
    env('ADMIN_OPS_ALLOWED_ORIGINS') ||
    'https://admin.amazingindex.com,http://localhost:3000,http://127.0.0.1:3000'
  const origins = new Set(
    raw
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  )

  for (const vercelHost of [
    env('VERCEL_URL'),
    env('VERCEL_BRANCH_URL'),
    env('VERCEL_PROJECT_PRODUCTION_URL'),
  ]) {
    const normalized = normalizeOriginHost(vercelHost)
    if (normalized) origins.add(normalized)
  }

  return origins
}

function allowedAdminIds(env: EnvGetter): Set<string> {
  const raw = env('ADMIN_OPS_ALLOWED_USER_IDS') || env('VITE_AHA_ALIYUN_ADMIN_USER_IDS') || ''
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((id) => UUID_RE.test(id)),
  )
}

interface AuthorizedAdmin {
  id: string
  email: string | null
  supabaseUrl: string
  serviceRoleKey: string
}

async function authorizeAdmin(
  request: Request,
  env: EnvGetter,
  fetcher: typeof fetch,
): Promise<AuthorizedAdmin | { error: string; status: number }> {
  const authHeader = request.headers.get('authorization') || ''
  if (!authHeader.startsWith('Bearer ')) {
    return { error: 'login_required', status: 401 }
  }

  const supabaseUrl = (
    env('SUPABASE_URL') ||
    env('VITE_AHA_ALIYUN_SUPABASE_URL') ||
    ''
  ).replace(/\/+$/, '')
  const serviceRoleKey = env('SUPABASE_SERVICE_ROLE_KEY') || ''
  const authApiKey =
    serviceRoleKey ||
    env('VITE_AHA_ALIYUN_SUPABASE_PUBLISHABLE_KEY') ||
    env('VITE_AHA_ALIYUN_SUPABASE_ANON_KEY') ||
    ''
  const allowedIds = allowedAdminIds(env)

  if (!supabaseUrl || !authApiKey || allowedIds.size === 0) {
    return { error: 'service_unavailable', status: 503 }
  }

  let authRes: Response
  try {
    authRes = await fetcher(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: authApiKey,
        Authorization: authHeader,
      },
      signal: AbortSignal.timeout(10000),
    })
  } catch {
    return { error: 'service_unavailable', status: 503 }
  }
  if (authRes.status >= 500 || authRes.status === 429) {
    return { error: 'service_unavailable', status: 503 }
  }
  if (!authRes.ok) {
    return { error: 'login_required', status: 401 }
  }

  const user = await authRes.json()
  const userId = typeof user?.id === 'string' ? user.id.toLowerCase() : ''
  const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : ''
  if (!userId || user?.is_anonymous || (user?.banned_until && Date.parse(user.banned_until) > Date.now())) {
    return { error: 'admin_required', status: 403 }
  }
  if (!allowedIds.has(userId)) {
    return { error: 'admin_required', status: 403 }
  }

  const requiredEmail = (env('ADMIN_OPS_ALLOWED_EMAIL') ?? 'szqsunny@outlook.com').trim().toLowerCase()
  if (requiredEmail && requiredEmail !== '*') {
    if (!user?.email_confirmed_at || email !== requiredEmail) {
      return { error: 'admin_email_mismatch', status: 403 }
    }
  }

  return { id: userId, email: email || null, supabaseUrl, serviceRoleKey }
}

async function writeAuditLog(
  actor: AuthorizedAdmin,
  entry: {
    action: string
    target_repo: string
    target_workflow?: string | null
    payload: Record<string, unknown>
    status: 'ok' | 'error'
    response_summary: string
  },
  fetcher: typeof fetch,
) {
  if (!actor.serviceRoleKey) return
  try {
    await fetcher(`${actor.supabaseUrl}/rest/v1/admin_audit_logs`, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        apikey: actor.serviceRoleKey,
        Authorization: `Bearer ${actor.serviceRoleKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        actor_id: actor.id,
        actor_email: actor.email,
        action: entry.action,
        target_repo: entry.target_repo,
        target_workflow: entry.target_workflow || null,
        payload: entry.payload,
        status: entry.status,
        response_summary: entry.response_summary.slice(0, 500),
      }),
    })
  } catch {
    // Audit logging failure must not mask the GitHub API result.
  }
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'ahaAdmin-ops',
    'Content-Type': 'application/json',
  }
}

async function handleAdminOps(
  request: Request,
  env: EnvGetter,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const origin = (request.headers.get('origin') || '').replace(/\/+$/, '')
  const origins = allowedOrigins(env)
  const originAllowed = !origin || origins.has(origin)

  const headers = new Headers({
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  })
  if (origin && originAllowed) {
    headers.set('Access-Control-Allow-Origin', origin)
  }

  const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers })

  if (origin && !originAllowed) return reply({ error: 'origin_denied' }, 403)
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405)

  const admin = await authorizeAdmin(request, env, fetcher)
  if ('error' in admin) return reply({ error: admin.error }, admin.status)

  const ghToken = env('GH_OPS_PAT') || ''
  if (!ghToken) return reply({ error: 'gh_token_not_configured' }, 503)

  let body: Record<string, unknown>
  try {
    const parsed = await request.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return reply({ error: 'invalid_request' }, 400)
    }
    body = parsed as Record<string, unknown>
  } catch {
    return reply({ error: 'invalid_request' }, 400)
  }

  const action = body.action

  if (action === 'runs') {
    const perRepo = Math.min(20, Math.max(1, Number(body.per_repo) || 8))
    const results = await Promise.all(
      ALLOWED_REPOS.map(async (repo) => {
        try {
          const res = await fetcher(
            `https://api.github.com/repos/${repo}/actions/runs?per_page=${perRepo}`,
            { headers: githubHeaders(ghToken), signal: AbortSignal.timeout(15000) },
          )
          if (!res.ok) {
            const text = await res.text().catch(() => '')
            return { repo, error: `GitHub ${res.status}: ${text.slice(0, 120)}`, runs: [] as any[] }
          }
          const data = await res.json()
          const runs = Array.isArray(data?.workflow_runs)
            ? data.workflow_runs.map((r: any) => ({
                id: r.id,
                repo,
                workflow_name: r.name || r.display_title || 'workflow',
                display_title: r.display_title || r.name || '',
                status: r.status,
                conclusion: r.conclusion,
                event: r.event,
                head_branch: r.head_branch,
                head_sha: typeof r.head_sha === 'string' ? r.head_sha.slice(0, 7) : '',
                created_at: r.created_at,
                updated_at: r.updated_at,
                html_url: r.html_url,
                actor: r.actor?.login || '',
              }))
            : []
          return { repo, error: null, runs }
        } catch (err: any) {
          return { repo, error: `GitHub fetch error: ${String(err?.message || err).slice(0, 120)}`, runs: [] as any[] }
        }
      }),
    )

    const allRuns = results
      .flatMap((r) => r.runs)
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    const repoErrors = Object.fromEntries(results.filter((r) => r.error).map((r) => [r.repo, r.error]))
    return reply({ runs: allRuns, errors: repoErrors })
  }

  if (action === 'dispatch') {
    const taskId = typeof body.task === 'string' ? body.task : ''
    const spec = (OPS_TASKS as Record<string, OpsTaskSpec | undefined>)[taskId]
    if (!spec) return reply({ error: 'unknown_task' }, 400)

    const rawInputs =
      body.inputs && typeof body.inputs === 'object' && !Array.isArray(body.inputs)
        ? (body.inputs as Record<string, unknown>)
        : {}

    let validatedInputs: Record<string, string>
    try {
      validatedInputs = spec.validateInputs(rawInputs)
    } catch (e: any) {
      return reply({ error: e?.message || 'invalid_inputs' }, 400)
    }

    const dispatchPayload: Record<string, unknown> = { ref: spec.ref }
    if (Object.keys(validatedInputs).length > 0) {
      dispatchPayload.inputs = validatedInputs
    }

    let res: Response
    try {
      res = await fetcher(
        `https://api.github.com/repos/${spec.repo}/actions/workflows/${spec.workflow}/dispatches`,
        {
          method: 'POST',
          headers: githubHeaders(ghToken),
          body: JSON.stringify(dispatchPayload),
          signal: AbortSignal.timeout(15000),
        },
      )
    } catch (err: any) {
      const msg = String(err?.message || err).slice(0, 200)
      await writeAuditLog(
        admin,
        {
          action: `dispatch:${taskId}`,
          target_repo: spec.repo,
          target_workflow: spec.workflow,
          payload: validatedInputs,
          status: 'error',
          response_summary: `NETWORK_ERROR ${msg}`,
        },
        fetcher,
      )
      return reply({ error: 'github_dispatch_network_error', detail: msg }, 502)
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      await writeAuditLog(
        admin,
        {
          action: `dispatch:${taskId}`,
          target_repo: spec.repo,
          target_workflow: spec.workflow,
          payload: validatedInputs,
          status: 'error',
          response_summary: `HTTP ${res.status} ${errText}`,
        },
        fetcher,
      )
      return reply({ error: `github_dispatch_failed_${res.status}`, detail: errText.slice(0, 200) }, 502)
    }

    await writeAuditLog(
      admin,
      {
        action: `dispatch:${taskId}`,
        target_repo: spec.repo,
        target_workflow: spec.workflow,
        payload: validatedInputs,
        status: 'ok',
        response_summary: `HTTP ${res.status} dispatched on ${spec.ref}`,
      },
      fetcher,
    )

    return reply({
      ok: true,
      task: taskId,
      repo: spec.repo,
      workflow: spec.workflow,
      ref: spec.ref,
      inputs: validatedInputs,
    })
  }

  if (action === 'cancel') {
    const repo = typeof body.repo === 'string' ? body.repo : ''
    const runId = Number(body.run_id)
    if (!(ALLOWED_REPOS as readonly string[]).includes(repo) || !Number.isInteger(runId) || runId <= 0) {
      return reply({ error: 'invalid_cancel_request' }, 400)
    }

    let res: Response
    try {
      res = await fetcher(`https://api.github.com/repos/${repo}/actions/runs/${runId}/cancel`, {
        method: 'POST',
        headers: githubHeaders(ghToken),
        signal: AbortSignal.timeout(15000),
      })
    } catch (err: any) {
      const msg = String(err?.message || err).slice(0, 200)
      await writeAuditLog(
        admin,
        {
          action: 'cancel_run',
          target_repo: repo,
          payload: { run_id: runId },
          status: 'error',
          response_summary: `NETWORK_ERROR ${msg}`,
        },
        fetcher,
      )
      return reply({ error: 'github_cancel_network_error', detail: msg }, 502)
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      await writeAuditLog(
        admin,
        {
          action: 'cancel_run',
          target_repo: repo,
          payload: { run_id: runId },
          status: 'error',
          response_summary: `HTTP ${res.status} ${errText}`,
        },
        fetcher,
      )
      return reply({ error: `github_cancel_failed_${res.status}`, detail: errText.slice(0, 200) }, 502)
    }

    await writeAuditLog(
      admin,
      {
        action: 'cancel_run',
        target_repo: repo,
        payload: { run_id: runId },
        status: 'ok',
        response_summary: `HTTP ${res.status} cancel accepted`,
      },
      fetcher,
    )

    return reply({ ok: true, repo, run_id: runId })
  }

  return reply({ error: 'unknown_action' }, 400)
}

export default {
  async fetch(request: Request): Promise<Response> {
    return handleAdminOps(request, (name) => process.env[name])
  },
}
