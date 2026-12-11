import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSourceDirectory, type CollectionReference } from '../src/lib/collectionSources.ts'
import { describeSchedule } from '../src/lib/collectionSchedule.ts'
import { readCollectionReference } from '../server/collection-reference.mjs'
import { sections, sectionLanding } from '../src/navigation/workspace.ts'
import type { JsonValue } from '../src/types/octopus.ts'

const ref: CollectionReference = {
  schedules: { daily: [{ cron: '40 16 * * *' }], hourly: [{ cron: '0 22,23,0-17 * * *' }], creators: [{ cron: '17 0 * * *' }] },
  creators: [
    { key: 'ig', name: 'Coach', platform: 'instagram', account: 'coach', profile: 'https://www.instagram.com/coach/' },
    { key: 'wb', name: '教练', platform: 'sina', account: '微博账号', profile: 'https://www.sina.cn/media/1234' },
    { key: 'jp', name: '作者', platform: 'ameba', account: 'jp', profile: 'https://ameblo.jp/jp/' },
    { key: 'unused', name: '未订阅', platform: 'naver', account: 'kr', profile: 'https://blog.naver.com/kr' },
  ],
}
function config(scraper: string, slug: string, source: Record<string, JsonValue>, daily = false) {
  return { scraper, sub_source_type: slug, input: { source }, name: slug, enabled: true, collection_schedule: daily ? 'daily' as const : null }
}

test('each scheduled source has one row, including accounts with no observations; keyword rules, manual and paused configs stay out', () => {
  const rows = [
    config('twitter_twscrape', 'leaders', { watch_accounts: ['@ElonMusk', 'NewAuthor'], tracked_keywords: ['AI'] }, true),
    config('twitter_feed', 'x_feed_accounts', { watch_accounts: ['elonmusk'] }),
    config('fitness_photos', 'fitness_photo_creators', { creators: ['ig', 'wb', 'jp'] }),
    config('rss', 'rss', { url: 'https://example.org/Foo' }, true),
    config('rss', 'same', { url: 'https://EXAMPLE.org/Foo' }, true),
    config('rss', 'lowercase', { url: 'https://example.org/foo' }, true),
    config('rss', 'manual', { url: 'https://manual.example.org' }),
    { ...config('rss', 'paused', { url: 'https://paused.example.org' }, true), enabled: false },
    { ...config('rss', 'archived', { url: 'https://archived.example.org' }, true), archived_at: '2026-12-01' },
    config('twitter_twscrape', 'only-keywords', { tracked_keywords: ['musk'] }, true),
  ]
  const catalog = buildSourceDirectory(rows, ref, [{ x_handle: 'elonmusk', name: 'Elon Musk', name_zh: '埃隆·马斯克' }])
  assert.deepEqual(catalog.issues, [])
  assert.equal(catalog.rows.length, 7)
  const musk = catalog.rows.find(row => row.kind === 'x' && row.name === 'Elon Musk')!
  assert.match(musk.search, /马斯克/)
  assert.deepEqual(musk.schedules, ['每个整点 · 06:00–次日 01:00', '每日 00:40'])
  assert.equal(catalog.rows.find(row => row.name === 'NewAuthor')?.address, '@NewAuthor')
  assert.equal(catalog.rows.find(row => row.kind === 'weibo')?.address, '@微博账号')
  assert.equal(catalog.rows.find(row => row.name === '作者')?.kind, 'website')
  assert.deepEqual(catalog.rows.slice(0,4).map(row => row.kind), ['website','x','instagram','weibo'])
})

test('invalid URLs and missing creators are reported; removing a schedule removes its targets', () => {
  const catalog = buildSourceDirectory([
    config('rss', 'url', { url: 'javascript:alert(1)' }, true),
    config('fitness_photos', 'fitness_photo_creators', { creators: ['gone', 'wb'] }),
    config('twitter_feed', 'x_feed_accounts', { watch_accounts: ['test'] }),
  ], { ...ref, schedules: { ...ref.schedules, hourly: [] } })
  assert.equal(catalog.issues.length, 2)
  assert.deepEqual(catalog.rows.map(row => row.kind), ['weibo'])
})
test('daily and cross-midnight cron display Beijing time without inventing intervals for other schedules', () => {
  assert.equal(describeSchedule({ cron: '17 0 * * *' }), '每日 08:17')
  assert.equal(describeSchedule({ cron: '17 8 * * *', timezone: 'Asia/Shanghai' }), '每日 08:17')
  assert.equal(describeSchedule({ cron: '0 * * * *' }), '每个整点')
  assert.equal(describeSchedule({ cron: '0 22,23,0-17 * * *' }), '每个整点 · 06:00–次日 01:00')
  assert.equal(describeSchedule({ cron: '5 14,16 * * *' }), '每日 00:05、22:05')
  assert.equal(describeSchedule({ cron: '0 1 * * 1' }), '0 1 * * 1（UTC）')
})

test('Octopus workflow cron and creator overrides are read from upstream with only directory fields exposed', async () => {
  const base = { key: 'ig', platform: 'instagram', profile: 'https://www.instagram.com/coach/', account: 'coach', name: 'Old', photos: ['example'] }
  const fake = async (url: string) => url.endsWith('.yml') ? new Response("on:\n  schedule:\n    - cron: '15 18 * * *'\n") :
    Response.json([url.endsWith('subscriptions.json') ? { ...base, name: 'New' } : base])
  const result = await readCollectionReference(fake as typeof fetch)
  assert.deepEqual(result.schedules.daily, [{ cron: '15 18 * * *', timezone: 'UTC' }])
  assert.equal(result.stateUnconfirmed, true)
  assert.equal(result.creators.length, 1)
  assert.equal(result.creators[0].name, 'New')
  assert.ok(!('photos' in result.creators[0]))
  await assert.rejects(() => readCollectionReference(async () => new Response('unavailable', { status: 503 })), /HTTP 503/)
})
test('a disabled GitHub workflow has no active schedule even when its cron remains in YAML', async () => {
  const fake = async (url: string) => {
    if (url.startsWith('https://api.github.com/')) return Response.json({ workflows:
      ['daily_sources', 'feed_collect', 'fitness_photos'].map(file => ({
        path: '.github/workflows/' + file + '.yml', state: file === 'feed_collect' ? 'disabled_manually' : 'active',
      })),
    })
    return url.endsWith('.yml') ? new Response("on:\n  schedule:\n    - cron: '00 01 * * *'") : Response.json([])
  }
  const result = await readCollectionReference(fake as typeof fetch)
  assert.equal(result.stateUnconfirmed, false)
  assert.equal(result.schedules.daily.length, 1)
  assert.deepEqual(result.schedules.hourly, [])
})

test('collection opens the source directory for owners and a public page for guests', () => {
  const collect = sections.find(section => section.id === 'collect')!
  assert.equal(sectionLanding(collect, true), 'octp-sources')
  assert.equal(sectionLanding(collect, false), 'collection')
})
