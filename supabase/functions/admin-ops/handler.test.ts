import assert from 'node:assert/strict'
import test from 'node:test'
import { handleAdminOps, type EnvGetter } from './handler.ts'

const ADMIN_UID = 'e3bffb6b-3a56-4c40-b47f-8bcb2de7916a'
const OTHER_UID = '11111111-2222-3333-4444-555555555555'

function makeEnv(overrides: Record<string, string | undefined> = {}): EnvGetter {
  const base: Record<string, string | undefined> = {
    SUPABASE_URL: 'https://supabase.example.test',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-fixture',
    ADMIN_OPS_ALLOWED_USER_IDS: ADMIN_UID,
    ADMIN_OPS_ALLOWED_EMAIL: 'szqsunny@outlook.com',
    ADMIN_OPS_ALLOWED_ORIGINS: 'https://admin.amazingindex.com,http://localhost:3000',
    GH_OPS_PAT: 'ghp_fixture_token',
    ...overrides,
  }
  return (key: string) => base[key]
}

interface RecordedCall {
  url: string
  method: string
  headers: Record<string, string>
  body?: unknown
}

function makeMockFetch(handlers: {
  authResponse?: () => Response
  githubResponse?: (url: string, init?: RequestInit) => Response
  auditResponse?: () => Response
}) {
  const calls: RecordedCall[] = []
  const fetcher: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const method = init?.method || 'GET'
    const rawHeaders = init?.headers instanceof Headers
      ? Object.fromEntries(init.headers.entries())
      : Array.isArray(init?.headers)
        ? Object.fromEntries(init.headers)
        : (init?.headers as Record<string, string> | undefined) || {}
    let parsedBody: unknown = undefined
    if (typeof init?.body === 'string') {
      try {
        parsedBody = JSON.parse(init.body)
      } catch {
        parsedBody = init.body
      }
    }
    calls.push({ url, method, headers: rawHeaders, body: parsedBody })

    if (url.endsWith('/auth/v1/user')) {
      if (handlers.authResponse) return handlers.authResponse()
      return new Response(
        JSON.stringify({
          id: ADMIN_UID,
          email: 'szqsunny@outlook.com',
          email_confirmed_at: '2026-01-01T00:00:00Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }

    if (url.includes('/rest/v1/admin_audit_logs')) {
      if (handlers.auditResponse) return handlers.auditResponse()
      return new Response(null, { status: 201 })
    }

    if (url.startsWith('https://api.github.com/')) {
      if (handlers.githubResponse) return handlers.githubResponse(url, init)
      return new Response(null, { status: 204 })
    }

    throw new Error(`Unexpected fetch URL: ${url}`)
  }

  return { fetcher, calls }
}

function makeRequest(body: unknown, opts: { origin?: string; auth?: string | null; method?: string } = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (opts.origin !== undefined) {
    headers.Origin = opts.origin
  } else {
    headers.Origin = 'https://admin.amazingindex.com'
  }
  if (opts.auth !== null) {
    headers.Authorization = opts.auth ?? 'Bearer valid-jwt-fixture'
  }
  const method = opts.method ?? 'POST'
  return new Request('https://supabase.example.test/functions/v1/admin-ops', {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  })
}

test('rejects disallowed origin with 403', async () => {
  const { fetcher, calls } = makeMockFetch({})
  const res = await handleAdminOps(
    makeRequest({ action: 'runs' }, { origin: 'https://evil.example.com' }),
    makeEnv(),
    fetcher,
  )
  assert.equal(res.status, 403)
  assert.deepEqual(await res.json(), { error: 'origin_denied' })
  assert.equal(calls.length, 0)
})

test('handles OPTIONS preflight for allowed origin', async () => {
  const { fetcher } = makeMockFetch({})
  const res = await handleAdminOps(makeRequest(null, { method: 'OPTIONS', auth: null }), makeEnv(), fetcher)
  assert.equal(res.status, 204)
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://admin.amazingindex.com')
})

test('rejects missing bearer token with 401', async () => {
  const { fetcher, calls } = makeMockFetch({})
  const res = await handleAdminOps(makeRequest({ action: 'runs' }, { auth: null }), makeEnv(), fetcher)
  assert.equal(res.status, 401)
  assert.deepEqual(await res.json(), { error: 'login_required' })
  assert.equal(calls.length, 0)
})

test('rejects non-allowlisted user UUID with 403', async () => {
  const { fetcher } = makeMockFetch({
    authResponse: () =>
      new Response(
        JSON.stringify({
          id: OTHER_UID,
          email: 'szqsunny@outlook.com',
          email_confirmed_at: '2026-01-01T00:00:00Z',
        }),
        { status: 200 },
      ),
  })
  const res = await handleAdminOps(makeRequest({ action: 'runs' }), makeEnv(), fetcher)
  assert.equal(res.status, 403)
  assert.deepEqual(await res.json(), { error: 'admin_required' })
})

test('rejects unconfirmed or wrong email even when UUID matches', async () => {
  const unconfirmed = makeMockFetch({
    authResponse: () =>
      new Response(
        JSON.stringify({
          id: ADMIN_UID,
          email: 'szqsunny@outlook.com',
          email_confirmed_at: null,
        }),
        { status: 200 },
      ),
  })
  const res1 = await handleAdminOps(makeRequest({ action: 'runs' }), makeEnv(), unconfirmed.fetcher)
  assert.equal(res1.status, 403)

  const wrongEmail = makeMockFetch({
    authResponse: () =>
      new Response(
        JSON.stringify({
          id: ADMIN_UID,
          email: 'other@example.com',
          email_confirmed_at: '2026-01-01T00:00:00Z',
        }),
        { status: 200 },
      ),
  })
  const res2 = await handleAdminOps(makeRequest({ action: 'runs' }), makeEnv(), wrongEmail.fetcher)
  assert.equal(res2.status, 403)
})

test('rejects unknown task and invalid inputs with 400 before calling GitHub', async () => {
  const { fetcher, calls } = makeMockFetch({})

  const badTask = await handleAdminOps(
    makeRequest({ action: 'dispatch', task: 'evil.shell_exec', inputs: {} }),
    makeEnv(),
    fetcher,
  )
  assert.equal(badTask.status, 400)
  assert.deepEqual(await badTask.json(), { error: 'unknown_task' })

  const badDate = await handleAdminOps(
    makeRequest({ action: 'dispatch', task: 'sync.run_test', inputs: { override_date: '2026/12/07' } }),
    makeEnv(),
    fetcher,
  )
  assert.equal(badDate.status, 400)
  assert.deepEqual(await badDate.json(), { error: 'invalid_date_input' })

  const badCleanup = await handleAdminOps(
    makeRequest({ action: 'dispatch', task: 'site.full_build', inputs: { cleanup: 'rm -rf' } }),
    makeEnv(),
    fetcher,
  )
  assert.equal(badCleanup.status, 400)
  assert.deepEqual(await badCleanup.json(), { error: 'invalid_cleanup_input' })

  const badDays = await handleAdminOps(
    makeRequest({ action: 'dispatch', task: 'octopus.feed_media_backfill', inputs: { days: 999 } }),
    makeEnv(),
    fetcher,
  )
  assert.equal(badDays.status, 400)
  assert.deepEqual(await badDays.json(), { error: 'invalid_days_input' })

  assert.equal(
    calls.filter((c) => c.url.startsWith('https://api.github.com/')).length,
    0,
  )
})

test('aggregates workflow runs across all 3 repos sorted by created_at desc', async () => {
  const { fetcher } = makeMockFetch({
    githubResponse: (url) => {
      if (url.includes('dooocs/octopus')) {
        return new Response(
          JSON.stringify({
            workflow_runs: [
              {
                id: 101,
                name: 'Global Scrape',
                display_title: 'Global Scrape',
                status: 'completed',
                conclusion: 'success',
                event: 'schedule',
                head_branch: 'main',
                head_sha: 'abcdef123456',
                created_at: '2026-12-07T02:00:00Z',
                updated_at: '2026-12-07T02:05:00Z',
                html_url: 'https://github.com/dooocs/octopus/actions/runs/101',
                actor: { login: 'szqsunny' },
              },
            ],
          }),
          { status: 200 },
        )
      }
      if (url.includes('dooocs/ahaIndexSync')) {
        return new Response(
          JSON.stringify({
            workflow_runs: [
              {
                id: 202,
                name: 'Run TEST',
                display_title: 'Run TEST',
                status: 'in_progress',
                conclusion: null,
                event: 'workflow_dispatch',
                head_branch: 'main',
                head_sha: '9876543210ab',
                created_at: '2026-12-07T04:00:00Z',
                updated_at: '2026-12-07T04:01:00Z',
                html_url: 'https://github.com/dooocs/ahaIndexSync/actions/runs/202',
                actor: { login: 'szqsunny' },
              },
            ],
          }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ workflow_runs: [] }), { status: 200 })
    },
  })

  const res = await handleAdminOps(makeRequest({ action: 'runs', per_repo: 5 }), makeEnv(), fetcher)
  assert.equal(res.status, 200)
  const payload = await res.json()
  assert.deepEqual(payload.errors, {})
  assert.equal(payload.runs.length, 2)
  assert.equal(payload.runs[0].id, 202)
  assert.equal(payload.runs[0].head_sha, '9876543')
  assert.equal(payload.runs[1].id, 101)
})

test('dispatches validated workflow and writes audit log', async () => {
  const { fetcher, calls } = makeMockFetch({})
  const res = await handleAdminOps(
    makeRequest({
      action: 'dispatch',
      task: 'sync.check_input',
      inputs: { override_date: '2026-12-07', injected: 'ignored' },
    }),
    makeEnv(),
    fetcher,
  )

  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.ok, true)
  assert.equal(body.repo, 'dooocs/ahaIndexSync')
  assert.equal(body.workflow, 'daily.yml')
  assert.deepEqual(body.inputs, { check_input: 'true', override_date: '2026-12-07' })

  const ghCall = calls.find((c) => c.url.includes('/actions/workflows/daily.yml/dispatches'))
  assert.ok(ghCall)
  assert.equal(ghCall.method, 'POST')
  assert.deepEqual(ghCall.body, {
    ref: 'main',
    inputs: { check_input: 'true', override_date: '2026-12-07' },
  })

  const auditCall = calls.find((c) => c.url.includes('/rest/v1/admin_audit_logs'))
  assert.ok(auditCall)
  assert.equal(auditCall.method, 'POST')
  assert.equal((auditCall.body as any).actor_id, ADMIN_UID)
  assert.equal((auditCall.body as any).action, 'dispatch:sync.check_input')
  assert.equal((auditCall.body as any).status, 'ok')
})

test('cancels allowlisted repo run and rejects non-allowlisted repo', async () => {
  const { fetcher, calls } = makeMockFetch({
    githubResponse: () => new Response(null, { status: 202 }),
  })

  const denied = await handleAdminOps(
    makeRequest({ action: 'cancel', repo: 'dooocs/otherRepo', run_id: 999 }),
    makeEnv(),
    fetcher,
  )
  assert.equal(denied.status, 400)
  assert.deepEqual(await denied.json(), { error: 'invalid_cancel_request' })

  const allowed = await handleAdminOps(
    makeRequest({ action: 'cancel', repo: 'dooocs/ahaIndex2', run_id: 123456 }),
    makeEnv(),
    fetcher,
  )
  assert.equal(allowed.status, 200)
  assert.deepEqual(await allowed.json(), { ok: true, repo: 'dooocs/ahaIndex2', run_id: 123456 })

  const ghCancel = calls.find((c) => c.url.endsWith('/repos/dooocs/ahaIndex2/actions/runs/123456/cancel'))
  assert.ok(ghCancel)
  assert.equal(ghCancel.method, 'POST')

  const auditCall = calls.find((c) => c.url.includes('/rest/v1/admin_audit_logs'))
  assert.ok(auditCall)
  assert.equal((auditCall.body as any).action, 'cancel_run')
  assert.equal((auditCall.body as any).status, 'ok')
})
