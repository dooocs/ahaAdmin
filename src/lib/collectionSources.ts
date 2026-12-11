import type { JsonValue, ScraperConfigRow } from '../types/octopus.ts'
import { describeSchedule, type Schedule } from './collectionSchedule.ts'

export const platformLabels = { website: '网站', x: 'X', instagram: 'Instagram', weibo: '微博' } as const
export type Platform = keyof typeof platformLabels
export const platforms = Object.keys(platformLabels) as Platform[]
export type PlanId = 'daily' | 'hourly' | 'creators'
export type CreatorProfile = { key: string; name: string; account: string; platform: string; profile: string }
export type CollectionReference = { schedules: Record<PlanId, Schedule[]>; creators: CreatorProfile[]; stateUnconfirmed?: boolean }
export type Identity = { x_handle: string; name: string; name_zh?: string }
type SourceConfig = Pick<ScraperConfigRow, 'name' | 'scraper' | 'sub_source_type' | 'enabled' | 'archived_at' | 'collection_schedule' | 'input'>
type Target = { kind: Platform; name: string; href: string; address?: string; aliases?: string[] }
export type SourceRow = { id: string; kind: Platform; name: string; href: string; address: string; schedules: string[]; search: string }
export type Directory = { rows: SourceRow[]; issues: string[] }

const websites: Record<string, string> = {
  product_hunt: 'https://www.producthunt.com/', github_trending: 'https://github.com/trending',
  github_search: 'https://github.com/search?type=repositories', devhunt: 'https://devhunt.org/',
  hf_papers: 'https://huggingface.co/papers', hf_model: 'https://huggingface.co/models',
  community_v2ex: 'https://www.v2ex.com/?tab=hot', community_linuxdo: 'https://linux.do/top?period=daily',
  show_hn: 'https://news.ycombinator.com/show', uneed: 'https://www.uneed.best/',
  microlaunch: 'https://microlaunch.net/', trustmrr: 'https://trustmrr.com/', arxiv: 'https://arxiv.org/search/',
}
const hnFeeds: Record<string, string> = { newstories: 'newest', topstories: 'news', beststories: 'best', askstories: 'ask', showstories: 'show', jobstories: 'jobs' }
const profilePlatforms: Record<string, Platform> = { sina: 'weibo', weibo: 'weibo', instagram: 'instagram', naver: 'website', ameba: 'website' }
const strings = (value: JsonValue | undefined): string[] => Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : []
const text = (value: JsonValue | undefined): string => typeof value === 'string' ? value.trim() : ''
const xKey = (value: string) => value.trim().replace(/^@+/, '').toLowerCase()

function publicUrl(value: string): URL | null {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url : null
  } catch {
    return null
  }
}

function websiteTargets(row: SourceConfig, source: Record<string, JsonValue>): Target[] {
  const site = (href: string, name = row.name): Target => ({ kind: 'website', name, href })
  const { scraper } = row
  if (Object.hasOwn(websites, scraper)) return [site(websites[scraper])]
  if (scraper === 'rss' || scraper === 'ai_blog') {
    return [site(text(scraper === 'rss' ? source.url : source.news_url) || text(source.base_url))]
  }
  if (scraper === 'hackernews') {
    const page = hnFeeds[text(source.feed) || 'newstories']
    return page ? [site('https://news.ycombinator.com/' + page)] : []
  }
  if (scraper === 'reddit') {
    const sub = text(source.subreddit) || 'LocalLLaMA'
    return [site('https://www.reddit.com/r/' + encodeURIComponent(sub) + '/top/')]
  }
  if (scraper === 'github_releases') {
    return strings(source.repositories).map(repo => site('https://github.com/' + repo.split('/').map(encodeURIComponent).join('/') + '/releases', repo))
  }
  if (scraper === 'npm_package_releases' || scraper === 'pypi_package_releases') {
    const npm = scraper === 'npm_package_releases'
    const packages = strings(source.packages).map(pkg => site(npm
      ? 'https://www.npmjs.com/package/' + pkg.split('/').map(encodeURIComponent).join('/')
      : 'https://pypi.org/project/' + encodeURIComponent(pkg) + '/', pkg))
    if (npm && Array.isArray(source.search_queries) && source.search_queries.length) packages.push(site('https://www.npmjs.com/search', 'npm 包搜索'))
    return packages
  }
  if (scraper === 'openreview') {
    return [...strings(source.venue_ids).map(id => site('https://openreview.net/group?id=' + encodeURIComponent(id), id)),
      ...strings(source.invitations).map(id => site('https://openreview.net/invitation?id=' + encodeURIComponent(id), id))]
  }
  if (scraper === 'lobsters') {
    const tags = strings(source.tags)
    return tags.length ? tags.map(tag => site('https://lobste.rs/t/' + encodeURIComponent(tag), 'Lobsters · ' + tag)) :
      [site('https://lobste.rs/' + encodeURIComponent(text(source.feed) || 'hottest'))]
  }
  return []
}

export function buildSourceDirectory(configs: SourceConfig[], reference: CollectionReference, identities: Identity[] = []): Directory {
  const creators = new Map(reference.creators.map(creator => [creator.key, creator]))
  const names = new Map(identities.filter(person => person.x_handle).map(person => [xKey(person.x_handle), person]))
  const labels = {
    hourly: reference.schedules.hourly.map(describeSchedule),
    daily: reference.schedules.daily.map(describeSchedule),
    creators: reference.schedules.creators.map(describeSchedule),
  }
  const scheduleOrder = [...new Set([...labels.hourly, ...labels.daily, ...labels.creators])]
  const directory = new Map<string, SourceRow>()
  const issues = new Set<string>()

  for (const config of configs) {
    if (!config.enabled || config.archived_at) continue
    const plans: PlanId[] = []
    if (config.sub_source_type === 'x_feed_accounts') plans.push('hourly')
    if (config.sub_source_type === 'fitness_photo_creators') plans.push('creators')
    if (config.collection_schedule === 'daily') plans.push('daily')
    const schedules = plans.flatMap(id => labels[id])
    if (!schedules.length) continue

    const source = config.input?.source
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      issues.add(config.name + ' 缺少来源配置')
      continue
    }
    let targets: Target[]
    if (config.scraper === 'twitter_feed' || config.scraper === 'twitter_twscrape') {
      targets = []
      for (const raw of strings(source.watch_accounts)) {
        const handle = raw.trim().replace(/^@+/, '')
        if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) { issues.add(config.name + ' 含无效 X 账号'); continue }
        const person = names.get(xKey(handle))
        targets.push({ kind: 'x', name: person?.name || person?.name_zh || handle, href: 'https://x.com/' + handle, address: '@' + handle, aliases: [person?.name_zh || ''] })
      }
      // Keyword-only searches have no subscribed account to display.
    } else if (config.scraper === 'fitness_photos') {
      targets = []
      for (const key of strings(source.creators)) {
        const creator = creators.get(key)
        const kind = creator && profilePlatforms[creator.platform]
        if (!creator || !kind) { issues.add(config.name + ' 无法识别主页 ' + key); continue }
        targets.push({ kind, name: creator.name, href: creator.profile, aliases: [key, creator.account], address: kind === 'website' ? undefined : '@' + creator.account.replace(/^@+/, '') })
      }
    } else {
      targets = websiteTargets(config, source)
      if (!targets.length) issues.add(config.name + ' 缺少可识别的网址')
    }

    for (const target of targets) {
      const url = publicUrl(target.href)
      if (!url) { issues.add(config.name + ' 含无效的网址'); continue }
      const address = target.address || url.host + url.pathname.replace(/\/$/, '') + url.search
      const id = target.kind + ':' + (target.kind === 'x' || target.kind === 'instagram' ? address.toLowerCase() : url.origin + url.pathname + url.search)
      let row = directory.get(id)
      if (!row) {
        row = { id, kind: target.kind, name: target.name, address, href: url.href, schedules: [], search: '' }
        directory.set(id, row)
      }
      for (const schedule of schedules) {
        if (!row.schedules.includes(schedule)) row.schedules.push(schedule)
      }
      row.search += ' ' + [target.name, address, url.href, config.name, ...(target.aliases || [])].join(' ').toLowerCase()
    }
  }
  // Show each platform on the first page without changing the collectors' priority within a platform.
  const groups: Record<Platform, SourceRow[]> = { website: [], x: [], instagram: [], weibo: [] }
  for (const row of directory.values()) {
    row.schedules.sort((a, b) => scheduleOrder.indexOf(a) - scheduleOrder.indexOf(b))
    groups[row.kind].push(row)
  }
  const rows: SourceRow[] = []
  const length = Math.max(...platforms.map(kind => groups[kind].length))
  for (let i = 0; i < length; i++) {
    for (const kind of platforms) if (groups[kind][i]) rows.push(groups[kind][i])
  }
  return { rows, issues: [...issues] }
}
