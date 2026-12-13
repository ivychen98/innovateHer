import { test } from 'node:test'
import assert from 'node:assert/strict'
import { liveClient } from '../src/live-api.js'

test('Supabase demo signs in by password and sends the selected topic to the on-site RPC', async t => {
  const calls = []
  const storage = new Map()
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    calls.push({ url, ...request })
    return new Response(JSON.stringify(calls.length === 1
      ? { access_token: 'demo-access', refresh_token: 'demo-refresh', expires_in: 300 }
      : { ready: true, confirmed: true }))
  })
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
  })
  t.after(() => { delete globalThis.sessionStorage })
  const api = liveClient()
  assert.equal(api.signedIn, false)
  await api.signIn('unburwomen-a@example.com', 'fake-password-for-unit-test')
  assert.match(calls[0].url, /grant_type=password$/)
  assert.equal(api.signedIn, true)
  assert.equal((await api.act('confirm-topic', undefined, 'Study pressure')).confirmed, true)
  assert.match(calls[1].url, /\/rpc\/uw_hackathon_action$/)
  assert.equal(calls[1].headers.Authorization, 'Bearer demo-access')
  assert.deepEqual(JSON.parse(calls[1].body), { action: 'confirm-topic', proposed_topic: null, expected_topic: 'Study pressure' })
})
