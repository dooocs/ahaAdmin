function isPublicKey(key: string): boolean {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true
  const pieces = key.split('.')
  if (pieces.length !== 3 || pieces.some(piece => !/^[A-Za-z0-9_-]+$/.test(piece))) return false
  try {
    const decode = (piece: string) => JSON.parse(atob(piece.replace(/-/g, '+').replace(/_/g, '/')))
    const [header, payload] = pieces.slice(0, 2).map(decode)
    return header?.alg === 'HS256' && header?.typ === 'JWT' && payload?.role === 'anon'
  } catch {
    return false
  }
}

export function readSupabaseConfig(env: Record<string, string | undefined>) {
  const value = env.VITE_AHA_ALIYUN_SUPABASE_URL?.trim()
  const keys = [env.VITE_AHA_ALIYUN_SUPABASE_PUBLISHABLE_KEY, env.VITE_AHA_ALIYUN_SUPABASE_ANON_KEY]
    .map(key => key?.trim() || '').filter(Boolean)
  const [key] = keys
  const allowedUserIds = new Set((env.VITE_AHA_ALIYUN_ADMIN_USER_IDS || '').split(',')
    .map(id => id.trim().toLowerCase()).filter(Boolean))

  if (!value) throw new Error('Set VITE_AHA_ALIYUN_SUPABASE_URL for ahaAdmin.')
  const url = new URL(value)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
      || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('VITE_AHA_ALIYUN_SUPABASE_URL must be a Supabase origin.')
  }
  if (!key || keys.some(value => !isPublicKey(value))) {
    throw new Error('Set a public VITE_AHA_ALIYUN_SUPABASE_PUBLISHABLE_KEY or legacy anon key for ahaAdmin.')
  }
  if (!allowedUserIds.size || [...allowedUserIds].some(id => !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id))) {
    throw new Error('Set VITE_AHA_ALIYUN_ADMIN_USER_IDS to the verified Supabase user UUIDs.')
  }
  return {
    url: url.origin,
    key,
    allowedUserIds,
    storageKey: 'sb-' + url.hostname.split('.')[0] + '-auth-token',
  }
}
