export const publicPages = [
  { id: 'overview', label: '运行总览' },
  { id: 'workflows', label: '工作流记录' },
  { id: 'published', label: '已发布内容' },
] as const

export const pipelineStages = ['采集', '加工', '构建发布', '上线核验'] as const

export const ownerGroups = [
  { label: pipelineStages[0], items: [
    { id: 'octp-configs', label: '采集源配置' },
    { id: 'octp-observations', label: '原始采集观测' },
    { id: 'raw', label: '日报原始素材' },
    { id: 'octp-logs', label: '采集运行日志' },
  ] },
  { label: pipelineStages[1], items: [
    { id: 'processed', label: '日报加工结果' },
    { id: 'feed-posts', label: '动态加工结果' },
    { id: 'octp-pipelines', label: '加工流程' },
    { id: 'scrapers', label: '日报订阅' },
    { id: 'content', label: '内容正文' },
    { id: 'prompts', label: 'Prompt 管理' },
    { id: 'ranking', label: '排序规则' },
    { id: 'qa', label: 'AI 质检' },
  ] },
  { label: pipelineStages[2], items: [
    { id: 'site-release', label: '站点发布任务' },
    { id: 'display', label: '日报展示内容' },
  ] },
  { label: pipelineStages[3], items: [
    { id: 'live-content', label: '主站可见内容' },
    { id: 'archives', label: '归档核对' },
  ] },
  { label: '运维', items: [
    { id: 'ops-center', label: '总览与任务调度' },
    { id: 'runs', label: 'Pipeline 运行' },
    { id: 'analytics', label: '内容表现分析' },
    { id: 'cfgsettings', label: '系统设置' },
  ] },
] as const

export type PublicPage = typeof publicPages[number]['id']
export type OwnerTab = typeof ownerGroups[number]['items'][number]['id']
