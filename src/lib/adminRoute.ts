const tabs = new Set([
  'ops-center', 'octp-configs', 'octp-observations', 'octp-logs', 'octp-pipelines',
  'raw', 'processed', 'content', 'display', 'archives', 'feed-posts', 'daily-break',
  'qa', 'scrapers', 'prompts', 'ranking', 'cfgsettings', 'runs', 'analytics',
])

export function readAdminRoute(search: string) {
  const params = new URLSearchParams(search)
  const tab = params.get('tab') || ''
  const date = params.get('date') || ''
  const run = params.get('run') || ''
  return {
    tab: tabs.has(tab) ? tab : 'ops-center',
    date: ['octp-logs','display'].includes(tab) && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
    run: tab === 'octp-logs' && /^[a-z0-9_-]{1,100}$/i.test(run) ? run : '',
  }
}

export function adminHref(route: ReturnType<typeof readAdminRoute>) {
  const params = new URLSearchParams({ tab: route.tab })
  if (route.date) params.set('date', route.date)
  if (route.run) params.set('run', route.run)
  return '/?' + params
}
