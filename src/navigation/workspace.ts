export const publicPages = [
  { id: 'overview', label: '运行总览' },
  { id: 'workflows', label: '工作流记录' },
  { id: 'published', label: '已发布内容' },
] as const

export const ownerGroups = [
  { label: '运维与触发', items: [
    { id: 'ops-center', label: '运维总览与触发' },
    { id: 'runs', label: 'Pipeline 运行' },
  ] },
  { label: '采集管理', items: [
    { id: 'octp-configs', label: '采集源配置' },
    { id: 'octp-observations', label: '原始采集观测' },
    { id: 'octp-logs', label: '采集运行日志' },
    { id: 'octp-pipelines', label: '加工流程' },
  ] },
  { label: '日报加工', items: [
    { id: 'processed', label: '加工内容' },
    { id: 'raw', label: '原始内容' },
    { id: 'content', label: '内容正文' },
    { id: 'display', label: '展示内容' },
    { id: 'archives', label: '日报归档' },
    { id: 'qa', label: 'AI 质检' },
  ] },
  { label: '日报配置', items: [
    { id: 'prompts', label: 'Prompt 管理' },
    { id: 'scrapers', label: '日报订阅' },
    { id: 'ranking', label: '排序规则' },
    { id: 'cfgsettings', label: '系统设置' },
  ] },
  { label: '动态与分析', items: [
    { id: 'feed-posts', label: '动态流内容' },
    { id: 'analytics', label: '每日爆点分析' },
  ] },
] as const

export type PublicPage = typeof publicPages[number]['id']
export type OwnerTab = typeof ownerGroups[number]['items'][number]['id']
