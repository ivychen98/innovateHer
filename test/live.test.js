import { test } from 'node:test'
import assert from 'node:assert/strict'
import { problem, progress, liveDemo, when } from '../src/live.js'

const base = { ready: true, exchange: 'none', invite: 'none', topic: null, myProposal: false, confirmed: false, started: false }

test('the next step follows the main line for both accounts', () => {
  assert.equal(progress({ ...base, isA: true }).next, 'send-exchange')
  assert.equal(progress({ ...base, isA: false }).next, 'wait-request')
  assert.equal(progress({ ...base, isA: false, exchange: 'pending' }).next, 'answer-exchange')
  assert.equal(progress({ ...base, isA: true, exchange: 'declined' }).next, 'resend-exchange')
  assert.equal(progress({ ...base, isA: true, exchange: 'accepted' }).next, 'send-invite')
  assert.equal(progress({ ...base, isA: false, exchange: 'accepted', invite: 'pending' }).next, 'answer-invite')
  const planning = { ...base, exchange: 'accepted', invite: 'accepted' }
  assert.equal(progress({ ...planning, isA: false }).next, 'propose')
  assert.equal(progress({ ...planning, isA: false, topic: 'Work', myProposal: true }).next, 'wait-confirm')
  assert.equal(progress({ ...planning, isA: true, topic: 'Work' }).next, 'confirm')
  assert.equal(progress({ ...planning, isA: true, topic: 'Work', confirmed: true }).step, 5)
  assert.deepEqual(progress({ ...planning, isA: true, topic: 'Work', confirmed: true, started: true }), { step: 6, next: 'done' })
})

test('failures map to notices a person can act on', () => {
  assert.equal(problem(new TypeError('fetch failed')), 'network')
  assert.equal(problem({ status: 400 }, true), 'login')
  assert.equal(problem({ status: 401 }), 'session')
  assert.equal(problem({ status: 400, code: 'P0001' }), 'stale')
  assert.equal(problem({ status: 403, code: '42501' }), 'denied')
  assert.equal(problem({ status: 500 }), 'action')
})

test('the proposer is told to wait and is not offered confirmation', async t => {
  const storage = new Map([['uw-hackathon-session', JSON.stringify({ access_token: 'x', refresh_token: 'y', expires_at: 9e9, email: 'unburwomen-b@example.com' })]])
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
  })
  t.after(() => { delete globalThis.sessionStorage })
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({
    ...base, isA: false, exchange: 'accepted', invite: 'accepted', topic: 'Saying no at work', myProposal: true,
  })))
  let html = ''
  const live = liveDemo({ addEventListener() {} }, { t: en => en, escape: String, render: () => { html = live.view() } })
  await live.refresh()
  assert.match(html, /Signed in as B/)
  assert.match(html, /unburwomen-b@example\.com/)
  assert.match(html, /You proposed this topic\. Waiting for A to confirm it\./)
  assert.doesNotMatch(html, /data-live-action="confirm-topic"/)
  assert.doesNotMatch(html, /email sent|已发邮件/i)
})

test('after co-creation starts, outlines then booking lead the way', () => {
  const started = { ...base, isA: true, exchange: 'accepted', invite: 'accepted', topic: 'Work', confirmed: true, started: true }
  const ep = (over = {}) => ({ started: true, mySubmitted: false, partnerSubmitted: false, booking: { status: 'none' }, ...over })
  assert.equal(progress({ ...started, ep: ep() }).next, 'outline-write')
  assert.equal(progress({ ...started, ep: ep({ mySubmitted: true }) }).next, 'outline-wait')
  const both = { mySubmitted: true, partnerSubmitted: true }
  assert.deepEqual(progress({ ...started, ep: ep(both) }), { step: 7, next: 'time-propose' })
  assert.equal(progress({ ...started, ep: ep({ ...both, booking: { status: 'pending', mine: true } }) }).next, 'time-wait')
  assert.equal(progress({ ...started, ep: ep({ ...both, booking: { status: 'pending', mine: false } }) }).next, 'time-answer')
  assert.equal(progress({ ...started, ep: ep({ ...both, booking: { status: 'cancelled' } }) }).next, 'time-propose')
  assert.deepEqual(progress({ ...started, ep: ep({ ...both, booking: { status: 'accepted' } }) }), { step: 8, next: 'booked' })
})

test('a booked time is shown in each person’s own time zone', () => {
  const at = '2030-01-15T09:00:00Z'
  assert.match(when(at, 'en-AU', 'Australia/Melbourne'), /8:00\s?pm/i)
  assert.match(when(at, 'en-AU', 'Asia/Seoul'), /6:00\s?pm/i)
  assert.ok(when(at, 'en-AU', 'Not/AZone'))
})
