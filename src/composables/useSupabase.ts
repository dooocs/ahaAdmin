import { createClient, type Session } from '@supabase/supabase-js'
import { ref, shallowRef } from 'vue'
import { readSupabaseConfig } from './supabaseConfig'

const { url: SUPABASE_URL, key: SUPABASE_ANON_KEY, storageKey } = readSupabaseConfig({
  VITE_AHA_ALIYUN_SUPABASE_URL: import.meta.env.VITE_AHA_ALIYUN_SUPABASE_URL,
  VITE_AHA_ALIYUN_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_AHA_ALIYUN_SUPABASE_PUBLISHABLE_KEY,
  VITE_AHA_ALIYUN_SUPABASE_ANON_KEY: import.meta.env.VITE_AHA_ALIYUN_SUPABASE_ANON_KEY,
  VITE_AHA_ALIYUN_ADMIN_USER_IDS: import.meta.env.VITE_AHA_ALIYUN_ADMIN_USER_IDS,
})
const supabase = shallowRef(createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { storageKey } }))
const authLoading = ref(true)
const isLoggedIn = ref(false)
const authUser = ref<{ id: string; name: string; login: string; avatar_url: string } | null>(null)
const authBusy = ref(false)
const authError = ref('')
let generation = 0
let activeToken = ''

async function verifySession(session: Session | null) {
  const token = session?.access_token || ''
  if (token && token === activeToken) return
  const attempt = ++generation
  activeToken = token
  if (!session || authUser.value?.id !== session.user.id) isLoggedIn.value = false
  authError.value = ''
  if (!session) {
    authUser.value = null
    authLoading.value = false
    return
  }
  const meta = session.user.user_metadata
  authUser.value = { id: session.user.id, name: meta.full_name || meta.name || '', login: meta.user_name || '', avatar_url: meta.avatar_url || '' }
  authLoading.value = true
  try {
    const response = await fetch('/api/admin-ops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ action: 'access' }), cache: 'no-store', signal: AbortSignal.timeout(12000),
    })
    const owner = response.ok && (await response.json()).owner === true
    if (attempt !== generation) return
    isLoggedIn.value = owner
    if (!owner) authError.value = response.status === 403 ? '此账号拥有游客只读权限。' : '账号验证暂未完成，可重新登录。'
    if (!owner) activeToken = ''
  } catch {
    if (attempt !== generation) return
    activeToken = ''
    isLoggedIn.value = false
    authError.value = '暂时无法验证账号，可继续查看公开内容。'
  } finally {
    if (attempt === generation) authLoading.value = false
  }
}

function setupAuthListener() {
  const { data } = supabase.value.auth.onAuthStateChange((_event, session) => { void verifySession(session) })
  return () => data.subscription.unsubscribe()
}

async function loginWithGithub() {
  authBusy.value = true
  authError.value = ''
  try {
    const { error } = await supabase.value.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: window.location.origin } })
    if (error) throw error
  } catch {
    authBusy.value = false
    authError.value = '暂时无法打开 GitHub 登录，请重试。'
  }
}

async function logout() {
  await verifySession(null)
  const { error } = await supabase.value.auth.signOut({ scope: 'local' })
  if (error) authError.value = '未能完成退出，请重试。'
}

export function useSupabase() {
  return { supabase, authLoading, authUser, isLoggedIn, authBusy, authError, logout, loginWithGithub, setupAuthListener, SUPABASE_URL, SUPABASE_ANON_KEY }
}
