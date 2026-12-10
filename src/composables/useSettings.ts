import { reactive } from 'vue'

const settings = reactive({
  supabaseUrl: new URL(import.meta.env.VITE_AHA_ALIYUN_SUPABASE_URL).origin,
  supabaseKey: '',
  deepseekKey: '',
  tableSuffix: '',
  isTest: false
})

export function useSettings() {
  const loadSettings = () => {
    const saved = localStorage.getItem('ai_admin_settings')
    if (!saved) return
    try {
      const parsed = JSON.parse(saved)
      if (!parsed || typeof parsed !== 'object') return
      settings.deepseekKey = typeof parsed.deepseekKey === 'string' ? parsed.deepseekKey : ''
      settings.tableSuffix = typeof parsed.tableSuffix === 'string' ? parsed.tableSuffix : ''
      settings.isTest = settings.tableSuffix === '_test' || Boolean(parsed.isTest && !settings.tableSuffix)
      if (settings.isTest && !settings.tableSuffix) settings.tableSuffix = '_test'
    } catch {
      localStorage.removeItem('ai_admin_settings')
    }
  }

  const saveSettings = () => {
    settings.tableSuffix = (settings.tableSuffix || '').trim()
    settings.isTest = settings.tableSuffix === '_test'
    localStorage.setItem('ai_admin_settings', JSON.stringify(settings))
  }

  const setEnv = (isTest: boolean) => {
    settings.isTest = isTest
    settings.tableSuffix = isTest ? '_test' : ''
    saveSettings()
  }

  const tableName = (base: string) => `${base}${settings.tableSuffix}`

  return { settings, loadSettings, saveSettings, setEnv, tableName }
}
