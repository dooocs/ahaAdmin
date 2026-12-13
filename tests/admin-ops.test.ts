import assert from 'node:assert/strict'
import test from 'node:test'
import adminOpsEndpoint from '../api/admin-ops.ts'

const ADMIN_UID = 'e3bffb6b-3a56-4c40-b47f-8bcb2de7916a'
const OTHER_UID = '11111111-2222-3333-4444-555555555555'

interface RecordedCall {
  url: string
  method: string
  headers: Record<string, string>
  body?: unknown
}

async function withMockRuntime<T>(
  opts: {
    env?: Record<string, string | undefined>
    authResponse?: () => Response
    githubResponse?: (url: string, init?: RequestInit) => Response
    auditResponse?: () => Response
  },
  fn: (calls: RecordedCall[]) => Promise<T>,
): Promise<T> {
  const envKeys = [
    'SUPABASE_URL',
    'VITE_AHA_ALIYUN_SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'VITE_AHA_ALIYUN_SUPABASE_PUBLISHABLE_KEY',
    'VITE_AHA_ALIYUN_SUPABASE_ANON_KEY',
    'ADMIN_OPS_ALLOWED_USER_IDS',
    'VITE_AHA_ALIYUN_ADMIN_USER_IDS',
    'ADMIN_OPS_ALLOWED_EMAIL',
    'ADMIN_OPS_ALLOWED_ORIGINS',
    'VERCEL_URL',
    'VERCEL_BRANCH_URL',
    'VERCEL_PROJECT_PRODUCTION_URL',
    'GH_OPS_PAT',
  ]
  const savedEnv = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]))
  const mergedEnv: Record<string, string | undefined> = {
    VITE_AHA_ALIYUN_SUPABASE_URL: 'https://supabase.example.test',
    VITE_AHA_ALIYUN_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    VITE_AHA_ALIYUN_ADMIN_USER_IDS: ADMIN_UID,
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-fixture',
    ADMIN_OPS_ALLOWED_EMAIL: 'szqsunny@outlook.com',
    ADMIN_OPS_ALLOWED_ORIGINS: 'https://admin.amazingindex.com,http://localhost:3000',
    GH_OPS_PAT: 'ghp_fixture_token',
    ...opts.env,
  }

  for (const key of envKeys) {
    const val = mergedEnv[key]
    if (val === undefined) delete process.env[key]
    else process.env[key] = val
  }

  const calls: RecordedCall[] = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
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
      if (opts.authResponse) return opts.authResponse()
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
      if (opts.auditResponse) return opts.auditResponse()
      return new Response(null, { status: 201 })
    }

    if (url.startsWith('https://api.github.com/') || url.startsWith('https://raw.githubusercontent.com/')) {
      if (opts.githubResponse) return opts.githubResponse(url, init)
      return new Response(null, { status: 204 })
    }

    throw new Error(`Unexpected fetch URL: ${url}`)
  }) as typeof fetch

  try {
    return await fn(calls)
  } finally {
    globalThis.fetch = originalFetch
    for (const key of envKeys) {
      const val = savedEnv[key]
      if (val === undefined) delete process.env[key]
      else process.env[key] = val
    }
  }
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
  return new Request('https://admin.amazingindex.com/api/admin-ops', {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  })
}

test('rejects disallowed origin with 403', async () => {
  await withMockRuntime({}, async (calls) => {
    const res = await adminOpsEndpoint.fetch(
      makeRequest({ action: 'runs' }, { origin: 'https://evil.example.com' }),
    )
    assert.equal(res.status, 403)
    assert.deepEqual(await res.json(), { error: 'origin_denied' })
    assert.equal(calls.length, 0)
  })
})

test('allows Vercel preview VERCEL_URL origin automatically', async () => {
  await withMockRuntime(
    {
      env: { VERCEL_URL: 'aha-admin-git-preview.vercel.app' },
      githubResponse: () => new Response(JSON.stringify({ workflow_runs: [] }), { status: 200 }),
    },
    async () => {
      const res = await adminOpsEndpoint.fetch(
        makeRequest({ action: 'runs' }, { origin: 'https://aha-admin-git-preview.vercel.app' }),
      )
      assert.equal(res.status, 200)
      assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://aha-admin-git-preview.vercel.app')
    },
  )
})

test('rejects missing bearer token with 401', async () => {
  await withMockRuntime({}, async (calls) => {
    const res = await adminOpsEndpoint.fetch(makeRequest({ action: 'runs' }, { auth: null }))
    assert.equal(res.status, 401)
    assert.deepEqual(await res.json(), { error: 'login_required' })
    assert.equal(calls.length, 0)
  })
})

test('rejects non-allowlisted user UUID with 403', async () => {
  await withMockRuntime(
    {
      authResponse: () =>
        new Response(
          JSON.stringify({
            id: OTHER_UID,
            email: 'szqsunny@outlook.com',
            email_confirmed_at: '2026-01-01T00:00:00Z',
          }),
          { status: 200 },
        ),
    },
    async () => {
      const res = await adminOpsEndpoint.fetch(makeRequest({ action: 'runs' }))
      assert.equal(res.status, 403)
      assert.deepEqual(await res.json(), { error: 'admin_required' })
    },
  )
})

test('rejects unconfirmed or wrong email even when UUID matches', async () => {
  await withMockRuntime(
    {
      authResponse: () =>
        new Response(
          JSON.stringify({
            id: ADMIN_UID,
            email: 'szqsunny@outlook.com',
            email_confirmed_at: null,
          }),
          { status: 200 },
        ),
    },
    async () => {
      const res = await adminOpsEndpoint.fetch(makeRequest({ action: 'runs' }))
      assert.equal(res.status, 403)
    },
  )

  await withMockRuntime(
    {
      authResponse: () =>
        new Response(
          JSON.stringify({
            id: ADMIN_UID,
            email: 'other@example.com',
            email_confirmed_at: '2026-01-01T00:00:00Z',
          }),
          { status: 200 },
        ),
    },
    async () => {
      const res = await adminOpsEndpoint.fetch(makeRequest({ action: 'runs' }))
      assert.equal(res.status, 403)
    },
  )
})

test('verifies auth via publishable key and skips audit write when SUPABASE_SERVICE_ROLE_KEY is unset', async () => {
  await withMockRuntime(
    {
      env: { SUPABASE_SERVICE_ROLE_KEY: undefined },
    },
    async (calls) => {
      const res = await adminOpsEndpoint.fetch(
        makeRequest({ action: 'dispatch', task: 'site.feed_deploy', inputs: {} }),
      )
      assert.equal(res.status, 200)
      const authCall = calls.find((c) => c.url.endsWith('/auth/v1/user'))
      assert.ok(authCall)
      assert.equal(authCall.headers.apikey, 'sb_publishable_fixture')
      assert.equal(calls.filter((c) => c.url.includes('/rest/v1/admin_audit_logs')).length, 0)
    },
  )
})

test('rejects unknown task and invalid inputs with 400 before calling GitHub', async () => {
  await withMockRuntime({}, async (calls) => {
    const badTask = await adminOpsEndpoint.fetch(
      makeRequest({ action: 'dispatch', task: 'evil.shell_exec', inputs: {} }),
    )
    assert.equal(badTask.status, 400)
    assert.deepEqual(await badTask.json(), { error: 'unknown_task' })

    const badDate = await adminOpsEndpoint.fetch(
      makeRequest({ action: 'dispatch', task: 'sync.run_test', inputs: { override_date: '2026/12/07' } }),
    )
    assert.equal(badDate.status, 400)
    assert.deepEqual(await badDate.json(), { error: 'invalid_date_input' })

    const badCleanup = await adminOpsEndpoint.fetch(
      makeRequest({ action: 'dispatch', task: 'site.full_build', inputs: { cleanup: 'rm -rf' } }),
    )
    assert.equal(badCleanup.status, 400)
    assert.deepEqual(await badCleanup.json(), { error: 'invalid_cleanup_input' })

    assert.equal(calls.filter((c) => c.url.startsWith('https://api.github.com/')).length, 0)
  })
})

test('aggregates workflow runs across all 3 repos sorted by created_at desc', async () => {
  await withMockRuntime(
    {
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
    },
    async () => {
      const res = await adminOpsEndpoint.fetch(makeRequest({ action: 'runs', per_repo: 5 }))
      assert.equal(res.status, 200)
      const payload = await res.json()
      assert.deepEqual(payload.errors, {})
      assert.equal(payload.runs.length, 2)
      assert.equal(payload.runs[0].id, 202)
      assert.equal(payload.runs[0].head_sha, '9876543')
      assert.equal(payload.runs[1].id, 101)
    },
  )
})

test('dispatches validated workflow with filtered inputs', async () => {
  await withMockRuntime({}, async (calls) => {
    const res = await adminOpsEndpoint.fetch(
      makeRequest({
        action: 'dispatch',
        task: 'sync.check_input',
        inputs: { override_date: '2026-12-07', injected: 'ignored' },
      }),
    )

    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.ok, true)
    assert.equal(body.repo, 'dooocs/ahaIndexSync')
    assert.equal(body.workflow, 'daily.yml')
    assert.deepEqual(body.inputs, { check_input: 'true', override_date: '2026-12-07' })

    const ghCall = calls.find((c) => c.url.includes('/actions/workflows/daily.yml/dispatches'))
    assert.ok(ghCall)
    assert.deepEqual(ghCall.body, {
      ref: 'main',
      inputs: { check_input: 'true', override_date: '2026-12-07' },
    })
  })
})

test('cancels allowlisted repo run and rejects non-allowlisted repo', async () => {
  await withMockRuntime(
    {
      githubResponse: () => new Response(null, { status: 202 }),
    },
    async (calls) => {
      const denied = await adminOpsEndpoint.fetch(
        makeRequest({ action: 'cancel', repo: 'dooocs/otherRepo', run_id: 999 }),
      )
      assert.equal(denied.status, 400)
      assert.deepEqual(await denied.json(), { error: 'invalid_cancel_request' })

      const allowed = await adminOpsEndpoint.fetch(
        makeRequest({ action: 'cancel', repo: 'dooocs/ahaIndex2', run_id: 123456 }),
      )
      assert.equal(allowed.status, 200)
      assert.deepEqual(await allowed.json(), { ok: true, repo: 'dooocs/ahaIndex2', run_id: 123456 })

      const ghCancel = calls.find((c) => c.url.endsWith('/repos/dooocs/ahaIndex2/actions/runs/123456/cancel'))
      assert.ok(ghCancel)
    },
  )
})

test('returns admin_email_mismatch when UUID matches but email differs', async () => {
  await withMockRuntime(
    {
      authResponse: () =>
        new Response(
          JSON.stringify({
            id: ADMIN_UID,
            email: 'walihome@users.noreply.github.com',
            email_confirmed_at: '2026-01-01T00:00:00Z',
          }),
          { status: 200 },
        ),
    },
    async () => {
      const res = await adminOpsEndpoint.fetch(makeRequest({ action: 'runs' }))
      assert.equal(res.status, 403)
      assert.deepEqual(await res.json(), { error: 'admin_email_mismatch' })
    },
  )
})

test('handles single-repo network timeout gracefully in runs without crashing', async () => {
  await withMockRuntime(
    {
      githubResponse: (url) => {
        if (url.includes('dooocs/octopus')) {
          throw new Error('AbortError: timeout')
        }
        return new Response(
          JSON.stringify({
            workflow_runs: [
              {
                id: 303,
                name: 'Run PROD',
                status: 'completed',
                conclusion: 'success',
                created_at: '2026-12-07T01:00:00Z',
              },
            ],
          }),
          { status: 200 },
        )
      },
    },
    async () => {
      const res = await adminOpsEndpoint.fetch(makeRequest({ action: 'runs' }))
      assert.equal(res.status, 200)
      const body = await res.json()
      assert.match(body.errors['dooocs/octopus'], /timeout/)
      assert.equal(body.runs.length, 2)
    },
  )
})

test('syntaxHighlightJson escapes HTML tags to prevent stored XSS', async () => {
  const { escapeHtml, syntaxHighlightJson } = await import('../src/composables/useSanitize.ts')
  assert.equal(escapeHtml('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;')
  const highlighted = syntaxHighlightJson({ title: '<script>alert("xss")</script>' })
  assert.ok(!highlighted.includes('<script>'))
  assert.ok(highlighted.includes('&lt;script&gt;'))
})


test('owner access is verified without a GitHub operations token', async () => {
  await withMockRuntime({ env: { GH_OPS_PAT: undefined } }, async calls => {
    const result = await adminOpsEndpoint.fetch(makeRequest({ action: 'access' }))
    assert.deepEqual(await result.json(), { owner: true })
    assert.equal(calls.length, 1)
  })
})

test('access requires the single confirmed owner even with old wildcard settings', async () => {
  await withMockRuntime({ env: { ADMIN_OPS_ALLOWED_EMAIL: '*' }, authResponse: () =>
    Response.json({ id: ADMIN_UID, email: 'someone@example.com', email_confirmed_at: '2026-01-01' })
  }, async () => {
    assert.equal((await adminOpsEndpoint.fetch(makeRequest({ action: 'access' }))).status, 403)
    assert.equal((await adminOpsEndpoint.fetch(makeRequest({ action: 'access' }, { auth:null }))).status, 401)
  })
})

test('collection reference requires an owner session and reads only public Octopus files without a GitHub token', async () => {
  await withMockRuntime({
    env: { GH_OPS_PAT: undefined },
    githubResponse: url => url.endsWith('.yml')
      ? new Response("on:\n  schedule:\n    - cron: '40 16 * * *'")
      : Response.json([]),
  }, async calls => {
    const guest = await adminOpsEndpoint.fetch(makeRequest({ action: 'collection_reference' }, { auth: null }))
    assert.equal(guest.status, 401)
    assert.equal(calls.length, 0)
    const owner = await adminOpsEndpoint.fetch(makeRequest({ action: 'collection_reference' }))
    assert.equal(owner.status, 200)
    assert.deepEqual((await owner.json()).schedules.daily, [{ cron: '40 16 * * *', timezone: 'UTC' }])
    const files = calls.filter(call => call.url.startsWith('https://raw.githubusercontent.com/dooocs/octopus/main/'))
    assert.equal(files.length, 5)
    for (const file of files) assert.equal(file.headers.Authorization, undefined)
  })
})

test('daily review and release dispatch only accept a reviewed batch id on main', async () => {
  await withMockRuntime({}, async calls => {
    const dispatch = (task: string, inputs: Record<string,string>) =>
      adminOpsEndpoint.fetch(makeRequest({action:'dispatch', task, inputs}))
    assert.equal((await dispatch('site.daily_release',{batch:'abc'})).status,400)
    assert.equal((await dispatch('sync.daily_review',{cleanup:'delete'})).status,200)
    assert.equal((await dispatch('site.daily_release',{batch:ADMIN_UID,cleanup:'delete',ref:'other'})).status,200)
    const releases=calls.filter(c=>c.url.endsWith('/dispatches'))
    assert.equal(releases.length,2)
    assert.ok(releases[0].url.includes('ahaIndexSync/actions/workflows/daily-lifecycle.yml'))
    assert.deepEqual(releases[0].body,{ref:'main'})
    assert.deepEqual(releases[1].body,{ref:'main',inputs:{daily_batch:ADMIN_UID,cleanup:'none'}})
  })
})
