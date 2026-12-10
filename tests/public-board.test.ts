import assert from 'node:assert/strict'
import test from 'node:test'
import { publicBoard } from '../api/public-board.ts'

const now = Date.parse('2026-12-09T18:00:00Z')
const base = 'https://admin.example.test/api/public-board'
test('board reads only fixed public sources and returns published fields', async () => {
  const urls = new Set<string>()
  const fetcher: typeof fetch = async (input, options) => {
    const u = new URL(String(input))
    urls.add(u.hostname)
    assert.equal(options?.method || 'GET', 'GET')
    assert.equal(new Headers(options?.headers).has('authorization'),false)
    if (u.pathname.includes('/data/archive/')) return Response.json({ days: [{ snapshot_date:'2026-12-10', item_count:5, top_story_title:'日报', internal:'omit' }] })
    if (u.pathname === '/feed') return new Response('<main class="feed-page"><ul class="feed-stream">' + '<li class="feed-post"><div class="feed-main">动态</div></li>'.repeat(65) + '<li class="feed-post"><span class="feed-name">作者</span><div class="feed-main feed-author-original">图集</div><time datetime="2026-12-10"></time></li></ul></main>')
    assert.equal(u.searchParams.get('created'),'2026-12-09T16:00:00.000Z..2026-12-10T15:59:59.000Z')
    assert.equal(u.searchParams.get('per_page'),'100')
    return Response.json({ workflow_runs: [
      { id:91,run_number:8,status:'completed',conclusion:'success',created_at:'2026-12-09T18:00:00Z', actor:'omit' },
      { id:27,run_number:7,status:'completed',conclusion:'failure',created_at:'2026-12-09T17:00:00Z', actor:'omit' },
    ] })
  }
  const result = await publicBoard(new Request(base),fetcher,now)
  const payload = await result.json()
  assert.deepEqual([...urls].sort(),['api.github.com','www.amazingindex.com'])
  assert.deepEqual(payload.archives,[{ date:'2026-12-10',count:5,title:'日报',source:'' }])
  assert.equal(payload.feed.length,66)
  assert.equal(payload.feed.at(-1).business,'fitness')
  assert.equal(Object.keys(payload.statuses).length,6)
  assert.deepEqual(payload.statuses['daily-collect'],{id:91,number:8,status:'success',time:'2026-12-09T18:00:00Z'})
  assert.deepEqual(payload.history['daily-collect'],[
    payload.statuses['daily-collect'],{id:27,number:7,status:'failure',time:'2026-12-09T17:00:00Z'},
  ])
  assert.doesNotMatch(JSON.stringify(payload),/omit/)
})

test('unavailable and empty results remain distinct; past days omit the live feed', async () => {
  const fetcher: typeof fetch = async input => {
    assert.doesNotMatch(String(input), /\/feed$/)
    if (String(input).includes('daily_sources.yml')) return new Response('',{status:503})
    return String(input).includes('/actions/') ? Response.json({workflow_runs:[]}) : new Response('',{status:503})
  }
  const data = await (await publicBoard(new Request(base+'?date=2026-12-09'),fetcher,now)).json()
  assert.equal(data.archives,null)
  assert.equal(data.feed,null)
  assert.equal(data.statuses['daily-build'].status,'none')
  assert.deepEqual(data.history['daily-build'],[])
  assert.equal(data.statuses['daily-collect'].status,'unavailable')
  assert.equal(data.history['daily-collect'],null)
})

test('public route accepts only GET and one supported business day', async () => {
  const never = async () => { throw Error('unexpected upstream') }
  assert.equal((await publicBoard(new Request(base,{method:'POST'}),never,now)).status,405)
  for(const suffix of ['?date=2026-12-01','?date=2026-12-10&date=2026-12-09','?source=elsewhere']) {
    assert.equal((await publicBoard(new Request(base+suffix),never,now)).status,400)
  }
})
