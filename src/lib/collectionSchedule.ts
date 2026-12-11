export type Schedule = { cron: string; timezone?: string }

function expandHours(field: string): number[] | null {
  if (field === '*') return Array.from({ length: 24 }, (_, hour) => hour)
  const hours = new Set<number>()
  for (const part of field.split(',')) {
    if (!/^\d{1,2}(-\d{1,2})?$/.test(part)) return null
    const [start, end = start] = part.split('-').map(Number)
    if (start > end || end > 23) return null
    for (let hour = start; hour <= end; hour++) hours.add(hour)
  }
  return [...hours]
}

export function describeSchedule({ cron, timezone = 'UTC' }: Schedule): string {
  const fallback = `${cron}（${timezone}）`
  const fields = cron.trim().split(/\s+/)
  const offset = timezone === 'UTC' || timezone === 'Etc/UTC' ? 8 : timezone === 'Asia/Shanghai' ? 0 : null
  if (offset === null || fields.length !== 5 || fields.slice(2).join(' ') !== '* * *') return fallback
  const [minute, hourField] = fields
  const hours = expandHours(hourField)
  if (!/^\d{1,2}$/.test(minute) || Number(minute) > 59 || !hours?.length) return fallback
  const local = new Set(hours.map(hour => (hour + offset) % 24))
  const minutes = minute.padStart(2, '0')
  const at = (hour: number) => `${String(hour).padStart(2, '0')}:${minutes}`
  const interval = Number(minute) === 0 ? '每个整点' : `每小时第 ${Number(minute)} 分钟`
  if (local.size === 24) return interval
  if (local.size === 1) return '每日 ' + at([...local][0])
  const starts = [...local].filter(hour => !local.has((hour + 23) % 24))
  if (starts.length === 1) {
    const start = starts[0]
    const end = (start + local.size - 1) % 24
    return `${interval} · ${at(start)}–${end < start ? '次日 ' : ''}${at(end)}`
  }
  return '每日 ' + [...local].sort((a, b) => a - b).map(at).join('、')
}
