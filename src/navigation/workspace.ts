export const publicPageLabels = {
  overview: '运行总览',
  workflows: '工作流记录',
  collection: '采集进度',
  processing: '加工进度',
  published: '已发布内容',
  builds: '构建记录',
} as const
export type PublicPage = keyof typeof publicPageLabels

function publicItem(id: PublicPage) {
  return { id, label: publicPageLabels[id] }
}

export const sections = [
  { id: 'dashboard', label: '大盘', items: [
    publicItem('overview'),
  ] },
  { id: 'collect', label: '采集', items: [
    { id: 'octp-sources', label: '采集来源' },
    publicItem('collection'),
    { id: 'octp-configs', label: '采集源配置' },
    { id: 'octp-observations', label: '原始采集观测' },
    { id: 'octp-logs', label: '采集运行日志' },
  ] },
  { id: 'process', label: '加工', items: [
    publicItem('processing'),
    { id: 'raw', label: '日报原始素材' },
    { id: 'processed', label: '日报加工结果' },
    { id: 'feed-posts', label: '动态加工结果' },
    { id: 'octp-pipelines', label: '加工流程' },
    { id: 'scrapers', label: '日报订阅' },
    { id: 'content', label: '内容正文' },
    { id: 'prompts', label: 'Prompt 管理' },
    { id: 'ranking', label: '排序规则' },
    { id: 'qa', label: 'AI 质检' },
  ] },
  { id: 'display', label: '展示', items: [
    publicItem('published'), publicItem('builds'),
    { id: 'display', label: '日报展示内容' },
    { id: 'site-release', label: '站点发布任务' },
    { id: 'archives', label: '归档核对' },
    { id: 'daily-review', label: '日报清理' },
    { id: 'analytics', label: '内容表现分析' },
  ] },
  { id: 'operations', label: '运维', items: [
    publicItem('workflows'),
    { id: 'ops-center', label: '任务调度' },
    { id: 'runs', label: '运行批次' },
    { id: 'cfgsettings', label: '系统设置' },
  ] },
] as const

export type Section = typeof sections[number]
export type PageId = Section['items'][number]['id']
export type OwnerTab = Exclude<PageId, PublicPage>
export function isPublicPage(id: PageId): id is PublicPage {
  return Object.hasOwn(publicPageLabels, id)
}

export function sectionLanding(section: Section, owner: boolean): PageId {
  return section.items.find(item => owner || isPublicPage(item.id))!.id
}

export const pipelineStages = ['采集', '加工', '构建发布', '上线核验'] as const
