import { parse } from 'yaml'

/** @typedef {import('../src/lib/collectionSources').CollectionReference} CollectionReference */

const root = 'https://raw.githubusercontent.com/dooocs/octopus/main/'
const workflows = {
  daily: 'daily_sources.yml',
  hourly: 'feed_collect.yml',
  creators: 'fitness_photos.yml',
}

async function readPublicFile(path, fetcher) {
  const response = await fetcher(root + path, { signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Error(`${path} · HTTP ${response.status}`)
  return response
}

async function readSchedules(file, fetcher) {
  const response = await readPublicFile('.github/workflows/' + file, fetcher)
  const trigger = parse(await response.text())?.on
  if (!trigger) throw new Error(file + ' 缺少工作流触发配置')
  const entries = trigger.schedule ?? []
  if (!Array.isArray(entries)) throw new Error(file + ' 的 schedule 格式无效')
  return entries.map(entry => {
    if (typeof entry?.cron !== 'string' || !entry.cron.trim()) throw new Error(file + ' 的 cron 格式无效')
    return { cron: entry.cron, timezone: entry.timezone || 'UTC' }
  })
}

async function readCreators(file, fetcher) {
  const response = await readPublicFile('crawler/sources/fitness_assets/' + file, fetcher)
  const rows = await response.json()
  if (!Array.isArray(rows)) throw new Error(file + ' 的主页目录格式无效')
  return rows.map(row => {
    const { key, name, account, platform, profile } = row
    if (![key, name, account, platform, profile].every(value => typeof value === 'string' && value.trim())) {
      throw new Error(file + ' 的主页记录缺少必要字段')
    }
    return { key, name, account, platform, profile }
  })
}

async function workflowStates(fetcher, token) {
  const endpoint = 'https://api.github.com/repos/dooocs/octopus/actions/workflows?per_page=100'
  const headers = { Accept: 'application/vnd.github+json' }
  if (token) headers.Authorization = 'Bearer ' + token
  try {
    const response = await fetcher(endpoint, { headers, signal: AbortSignal.timeout(6000) })
    if (!response.ok) return new Map()
    const { workflows: entries } = await response.json()
    return new Map(entries.map(entry => [entry.path, entry.state]))
  } catch {
    return new Map()
  }
}

/** @param {typeof fetch} fetcher @param {string} [token] @returns {Promise<CollectionReference>} */
export async function readCollectionReference(fetcher, token = '') {
  const [scheduleEntries, base, subscriptions, states] = await Promise.all([
    Promise.all(Object.entries(workflows).map(async ([id, file]) => [id, await readSchedules(file, fetcher)])),
    readCreators('creators.json', fetcher),
    readCreators('subscriptions.json', fetcher),
    workflowStates(fetcher, token),
  ])
  const creators = new Map([...base, ...subscriptions].map(person => [person.key, person]))
  const schedules = Object.fromEntries(scheduleEntries)
  let stateUnconfirmed = false
  for (const [id, file] of Object.entries(workflows)) {
    const state = states.get('.github/workflows/' + file)
    if (!state) stateUnconfirmed = true
    else if (state !== 'active') schedules[id] = []
  }
  return { schedules, creators: [...creators.values()], stateUnconfirmed }
}

// Cache only Octopus's public workflow definitions and creator directory, never owner data.
/** @type {{value: CollectionReference; expires: number} | undefined} */
let cached
/** @type {Promise<CollectionReference> | undefined} */
let pending
export function getCollectionReference(fetcher, token = '') {
  if (cached && cached.expires > Date.now()) return Promise.resolve(cached.value)
  if (!pending) {
    pending = readCollectionReference(fetcher, token)
      .then(value => {
        if (!value.stateUnconfirmed) cached = { value, expires: Date.now() + 300_000 }
        return value
      })
      .finally(() => { pending = undefined })
  }
  return pending
}
