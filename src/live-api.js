// Public browser configuration for the dedicated Unburwomen Supabase project.
const url = 'https://esnwaeenjgxweysjnezi.supabase.co'
const publicKey = 'sb_publishable_myWjc9eOCKFz1erMxlnj1w_r0mSfJL_'
const anonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVzbndhZWVuamd4d2V5c2puZXppIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcxMjY0NzcsImV4cCI6MjExMjcwMjQ3N30.UVyn1Pv4VcuEEohzkEHqUnQayDuXn1lew1AeNohh-vI'
const storagePath = '/storage/v1/object/'
const recordingPath = path => 'uw-recordings/' + path.split('/').map(encodeURIComponent).join('/')
const sessionKey = 'uw-hackathon-session'
// Each tab keeps its own sign-in (so two accounts can be open side by side), and the latest
// sign-in is also remembered on this device, so closing the tab does not sign the person out.
const store = {
  get() {
    try { return JSON.parse(sessionStorage.getItem(sessionKey)) || JSON.parse(localStorage.getItem(sessionKey)) } catch { return null }
  },
  set(value) {
    try {
      if (value) {
        sessionStorage.setItem(sessionKey, JSON.stringify(value))
        localStorage.setItem(sessionKey, JSON.stringify(value))
      } else {
        const mine = JSON.parse(sessionStorage.getItem(sessionKey) || 'null')
        const remembered = JSON.parse(localStorage.getItem(sessionKey) || 'null')
        sessionStorage.removeItem(sessionKey)
        if (!mine || !remembered || remembered.user === mine.user || remembered.email === mine.email) localStorage.removeItem(sessionKey)
      }
    } catch {}
  },
}

async function request(path, payload, token, { method = 'POST', prefer, binary, audio = false } = {}) {
  const headers = { apikey: publicKey, 'Content-Type': binary?.type || 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  if (prefer) headers.Prefer = prefer
  const response = await fetch(url + path, { method, headers, body: method === 'GET' ? undefined : binary || JSON.stringify(payload) })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    const error = new Error(body.message || body.msg || 'Supabase request failed')
    error.status = response.status
    error.code = body.code || body.error_code || body.error || ''
    throw error
  }
  if (audio) return response.blob()
  const text = await response.text()
  return text ? JSON.parse(text) : null
}

// The user id is the token's subject; older saved sessions did not keep it separately.
function subjectOf(token) {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub || '' } catch { return '' }
}

export function liveClient() {
  let session = store.get()
  if (session && !session.user) session.user = subjectOf(session.access_token)
  let refreshing
  const remember = result => {
    session = {
      access_token: result.access_token,
      refresh_token: result.refresh_token,
      expires_at: result.expires_at || Math.floor(Date.now() / 1000) + result.expires_in,
      email: result.user?.email || session?.email || '',
      user: result.user?.id || subjectOf(result.access_token) || session?.user || '',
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
  // Run a request with the signed-in token, refreshing it once if it has expired.
  async function authed(path, payload, options) {
    if (!session) throw Object.assign(new Error('Sign in required'), { status: 401, code: 'signed_out' })
    if (session.expires_at <= Date.now() / 1000 + 30) await refresh()
    try {
      return await request(path, payload, session.access_token, options)
    } catch (error) {
      if (error.status !== 401) throw error
      await refresh()
      return request(path, payload, session.access_token, options)
    }
  }
  const rpc = (name, payload) => authed('/rest/v1/rpc/' + name, payload)
  // Database row <-> card fields used by the page.
  const toRow = card => ({
    owner: session?.user, nickname: (card.name || '').trim(), places: card.place || [], place_other: card.placeOther || '',
    languages: card.speech || [], language_other: card.speechOther || '', gender: card.gender || '',
    topics: card.topics || [], topic_other: card.otherTopic || '', bio: card.bio || '', bio_lang: card.lang || 'en',
    availability: card.availability || '',
  })
  const fromPublished = (p = {}) => ({
    name: p.nickname || '', place: p.places || [], placeOther: p.place_other || '', speech: p.languages || [],
    speechOther: p.language_other || '', topics: p.topics || [], otherTopic: p.topic_other || '', bio: p.bio || '', lang: p.bio_lang || 'en',
  })
  return {
    get signedIn() { return Boolean(session) },
    get email() { return session?.email || '' },
    get userId() { return session?.user || '' },
    toCard: published => ({ ...fromPublished(published), availability: published?.availability || '' }),
    async signIn(email, password) {
      remember(await request('/auth/v1/token?grant_type=password', { email, password }))
    },
    // UW-21: create an account. Returns false when the project still asks for email confirmation.
    async signUp(email, password) {
      const result = await request('/auth/v1/signup', { email, password })
      if (!result?.access_token) return false
      remember(result)
      return true
    },
    // UW-23: the signed-in member's own card (null when she has none yet).
    async myCard() {
      const rows = await authed('/rest/v1/uw_cards?select=*&owner=eq.' + encodeURIComponent(session.user), null, { method: 'GET' })
      const row = rows?.[0]
      if (!row) return null
      return {
        card: { ...fromPublished(row), name: row.nickname, gender: row.gender, availability: row.availability },
        published: Boolean(row.published), shown: row.show_in_discover, updatedAt: row.updated_at,
      }
    },
    async saveCard(card) {
      await authed('/rest/v1/uw_cards?on_conflict=owner', toRow(card), { prefer: 'resolution=merge-duplicates,return=minimal' })
    },
    async confirmCard(card) {
      await this.saveCard(card)
      return rpc('uw_confirm_card', {})
    },
    // UW-24 / UW-32a: show or hide the confirmed card in Discover.
    async showCard(shown) {
      await authed('/rest/v1/uw_cards?owner=eq.' + encodeURIComponent(session.user), { show_in_discover: shown }, { method: 'PATCH', prefer: 'return=minimal' })
    },
    // The flow between the signed-in member and another member (migration 202612130005).
    async pair(partner, action, proposedTopic, expectedTopic) {
      return rpc('uw_pair_action', { partner, action, proposed_topic: proposedTopic ?? null, expected_topic: expectedTopic ?? null })
    },
    async pairEpisode(partner, action, { body, at, language, version } = {}) {
      let zone = null
      try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || null } catch {}
      return rpc('uw_pair_episode', { partner, action, body: body ?? null, at: at ?? null, talk_language: language ?? null, zone, expected_version: version ?? null })
    },
    // UW-26a: everyone the member has a request, invitation or episode with.
    async myPairs() {
      return (await rpc('uw_my_pairs', {})) || []
    },
    // UW-34: blocking is mutual and silent; reports can be written but never read back.
    async block(partner, on = true) {
      return rpc('uw_block', { partner, block: on })
    },
    async report(partner, reason, details = '', alsoBlock = false) {
      return rpc('uw_report', { partner, reason, details, also_block: alsoBlock })
    },
    // UW-37 to UW-39b: recording room. Consent is stored per member; call set-up messages go through the database.
    async room(partner, action = 'read') {
      return rpc('uw_pair_room', { partner, action })
    },
    async roomSend(partner, kind, payload = '') {
      return rpc('uw_room_send', { partner, kind, payload })
    },
    async roomPoll(partner, after = 0) {
      return (await rpc('uw_room_poll', { partner, after })) || []
    },
    // The same room for the two-account demo (A and B on #live).
    async demoRoom(action = 'read') {
      return rpc('uw_demo_room', { action })
    },
    async demoRoomSend(kind, payload = '') {
      return rpc('uw_demo_room_send', { kind, payload })
    },
    async demoRoomPoll(after = 0) {
      return (await rpc('uw_demo_room_poll', { after })) || []
    },
    async release(partner, action = 'read', expected = null, objectPath = null) {
      return rpc('uw_episode_release_action', { partner: partner === 'demo' ? null : partner, action, expected, object_path: objectPath })
    },
    async uploadRecording(blob) {
      const type = blob.type.split(';')[0]
      const path = session.user + '/' + crypto.randomUUID() + (type === 'audio/mp4' ? '.m4a' : '.webm')
      await authed(storagePath + recordingPath(path), null, { binary: blob.slice(0, blob.size, type) })
      return path
    },
    async reviewAudio(path) {
      return authed(storagePath + 'authenticated/' + recordingPath(path), null, { method: 'GET', audio: true })
    },
    async publicAudio(episode) {
      const path = await request('/rest/v1/rpc/uw_public_episode', { episode }, anonKey)
      return path ? request(storagePath + 'authenticated/' + recordingPath(path), null, anonKey, { method: 'GET', audio: true }) : null
    },
    async myBlocks() {
      return ((await rpc('uw_my_blocks', {})) || []).map(row => ({ id: row.partner, name: row.nickname }))
    },
    // Discover works for visitors too.
    async discover() {
      const rows = session ? await rpc('uw_discover', {}) : await request('/rest/v1/rpc/uw_discover', {})
      return (rows || []).map(row => ({ id: row.id, mine: row.mine, ...fromPublished(row.card) }))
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
