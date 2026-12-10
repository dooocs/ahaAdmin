import { parse } from 'node-html-parser'

const SITE = 'https://www.amazingindex.com'
const flows = [
  ['daily-collect', 'octopus', 'daily_sources.yml'],
  ['daily-process', 'ahaIndexSync', 'daily.yml'],
  ['daily-build', 'ahaIndex2', 'build-deploy.yml'],
  ['feed-process', 'octopus', 'feed_collect.yml'],
  ['fitness-process', 'octopus', 'fitness_photos.yml'],
  ['feed-build', 'ahaIndex2', 'feed-deploy.yml'],
] as const

const dayAt = (time: number) => new Date(time + 8 * 3600_000).toISOString().slice(0, 10)
const short = (value: unknown, max = 160) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

async function get(url: string, fetcher: typeof fetch) {
  const response = await fetcher(url, {
    headers: { 'User-Agent': 'AmazingIndex-public-board/1' },
    redirect: 'error', signal: AbortSignal.timeout(7000),
  })
  if (!response.ok) throw new Error('upstream_unavailable')
  return response
}

async function editions(date: string, fetcher: typeof fetch) {
  const json = await (await get(SITE + '/data/archive/' + date.slice(0, 7) + '.json', fetcher)).json()
  if (!Array.isArray(json.days)) throw new Error('invalid_archive')
  return json.days.filter((d: any) => typeof d.snapshot_date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(d.snapshot_date) && d.snapshot_date <= date).slice(0, 31)
    .map((d: any) => ({ date: d.snapshot_date, count: Number(d.item_count) || 0, title: short(d.top_story_title), source: short(d.top_story_source, 60) }))
}

async function publicFeed(fetcher: typeof fetch) {
  const doc = parse(await (await get(SITE + '/feed', fetcher)).text())
  if (!doc.querySelector('.feed-page')) throw new Error('invalid_feed')
  return doc.querySelectorAll('.feed-stream .feed-post').map(post => ({
    business: (post.querySelector('.feed-native-gallery') || post.querySelector('.feed-author-original')) ? 'fitness' : 'feed',
    author: short(post.querySelector('.feed-name')?.text, 60),
    published: short(post.querySelector('time')?.getAttribute('datetime'), 40),
    title: short(post.querySelector('.feed-main')?.text) || '媒体动态',
  }))
}

async function workflow(repo: string, file: string, day: string, fetcher: typeof fetch) {
  const start = Date.parse(day + 'T00:00:00+08:00')
  const range = new Date(start).toISOString() + '..' + new Date(start + 86400_000 - 1000).toISOString()
  const params = new URLSearchParams({ branch: 'main', per_page: '100', created: range })
  const url = 'https://api.github.com/repos/dooocs/' + repo + '/actions/workflows/' + file + '/runs?' + params
  const data = await (await get(url, fetcher)).json()
  if (!Array.isArray(data.workflow_runs)) throw new Error('invalid_runs')
  return data.workflow_runs.map((run: { status: string; conclusion: string; created_at: string; id?: number; run_number?: number }) => {
    const status = run.status === 'completed'
      ? ['success','failure','cancelled','skipped','timed_out','neutral'].includes(run.conclusion) ? run.conclusion : 'other'
      : run.status === 'in_progress' ? 'running' : 'queued'
    return {
      status, time: short(run.created_at, 32),
      ...(typeof run.id === 'number' && Number.isSafeInteger(run.id) && run.id > 0 ? { id: run.id } : {}),
      ...(typeof run.run_number === 'number' && Number.isSafeInteger(run.run_number) && run.run_number > 0 ? { number: run.run_number } : {}),
    }
  })
}

export async function publicBoard(request: Request, fetcher: typeof fetch = fetch, now = Date.now()) {
  if (request.method !== 'GET') return Response.json({ error: 'method_not_allowed' }, { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' } })
  const params = new URL(request.url).searchParams
  const date = params.get('date') ?? dayAt(now)
  const validDates = Array.from({ length: 7 }, (_, i) => dayAt(now - i * 86400_000))
  if (!validDates.includes(date) || [...params.keys()].some(k => k !== 'date') || params.getAll('date').length > 1)
    return Response.json({ error: 'invalid_date' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })

  const [archives, feed, results] = await Promise.all([
    editions(date, fetcher).catch(() => null),
    date === validDates[0] ? publicFeed(fetcher).catch(() => null) : Promise.resolve(null),
    Promise.all(flows.map(async ([key, repo, file]) => [key,
      await workflow(repo, file, date, fetcher).catch(() => null)] as const)),
  ])
  const statuses = Object.fromEntries(results.map(([key, rows]) => [
    key, rows?.[0] || { status: rows ? 'none' : 'unavailable', time: null },
  ]))
  return Response.json({ date, archives, feed, statuses, history: Object.fromEntries(results) }, {
    headers: { 'Cache-Control': 'public, max-age=60, s-maxage=600, stale-while-revalidate=1800' },
  })
}

export default { fetch(request: Request) { return publicBoard(request) } }
