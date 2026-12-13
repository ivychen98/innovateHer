// Public browser configuration for the dedicated Unburwomen Supabase project.
const url = 'https://esnwaeenjgxweysjnezi.supabase.co'
const publicKey = 'sb_publishable_myWjc9eOCKFz1erMxlnj1w_r0mSfJL_'
const sessionKey = 'uw-hackathon-session'
const store = {
  get() {
    try { return JSON.parse(sessionStorage.getItem(sessionKey)) } catch { return null }
  },
  set(value) {
    try {
      if (value) sessionStorage.setItem(sessionKey, JSON.stringify(value))
      else sessionStorage.removeItem(sessionKey)
    } catch {}
  },
}

async function request(path, payload, token) {
  const headers = { apikey: publicKey, 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const response = await fetch(url + path, { method: 'POST', headers, body: JSON.stringify(payload) })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    const error = new Error(body.message || body.msg || 'Supabase request failed')
    error.status = response.status
    error.code = body.code || body.error_code || body.error || ''
    throw error
  }
  return response.status === 204 ? null : response.json()
}

export function liveClient() {
  let session = store.get()
  let refreshing
  const remember = result => {
    session = {
      access_token: result.access_token,
      refresh_token: result.refresh_token,
      expires_at: result.expires_at || Math.floor(Date.now() / 1000) + result.expires_in,
      email: result.user?.email || session?.email || '',
    }
    store.set(session)
  }
  async function refresh() {
    if (!refreshing) {
      refreshing = request('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh_token })
        .then(remember).catch(error => {
          if ([400, 401, 403].includes(error.status)) {
            session = null
            store.set(null)
          }
          throw error
        }).finally(() => { refreshing = undefined })
    }
    return refreshing
  }
  async function rpc(name, payload) {
    if (!session) throw new Error('Sign in required')
    if (session.expires_at <= Date.now() / 1000 + 30) await refresh()
    try {
      return await request('/rest/v1/rpc/' + name, payload, session.access_token)
    } catch (error) {
      if (error.status !== 401) throw error
      await refresh()
      return request('/rest/v1/rpc/' + name, payload, session.access_token)
    }
  }
  return {
    get signedIn() { return Boolean(session) },
    get email() { return session?.email || '' },
    async signIn(email, password) {
      remember(await request('/auth/v1/token?grant_type=password', { email, password }))
    },
    async signOut() {
      if (refreshing) await refreshing.catch(() => {})
      const token = session?.access_token
      session = null
      store.set(null)
      if (token) await request('/auth/v1/logout?scope=local', {}, token).catch(() => {})
    },
    async act(action, proposedTopic, expectedTopic) {
      return rpc('uw_hackathon_action', { action, proposed_topic: proposedTopic ?? null, expected_topic: expectedTopic ?? null })
    },
    // UW-30/31: outlines and booking, available once both have started co-creating.
    async episode(action, { body, at, language, version } = {}) {
      let zone = null
      try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || null } catch {}
      return rpc('uw_episode_action', { action, body: body ?? null, at: at ?? null, talk_language: language ?? null, zone, expected_version: version ?? null })
    },

  }
}
