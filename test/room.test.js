import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recordingRoom } from '../src/room.js'

function setup(rooms) {
  const calls = []
  let click
  const root = { addEventListener: (type, listener) => { if (type === 'click') click = listener }, querySelector: () => null }
  const api = {
    async room(partner, action = 'read') { calls.push(['room', action]); const result = rooms.shift(); if (result instanceof Error) throw result; return result },
    async roomSend(partner, kind) { calls.push(['send', kind]); return 1 },
    async roomPoll() { return [] },
  }
  const env = { setInterval: () => 0, clearInterval() {}, setTimeout: () => 0 }
  let draws = 0
  const room = recordingRoom({ root, t: en => en, escape: value => String(value).replace(/</g, '&lt;'), api, partner: 'p1', name: '<Mia>',
    redraw: () => { draws++ }, active: () => true, env })
  const press = action => click({ target: { closest: () => ({ dataset: { roomAction: action } }) } })
  return { room, calls, press, draws: () => draws }
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0))

test('the room stays hidden until it is open, and escapes the partner name', async () => {
  const closed = setup([{ open: false }])
  assert.equal(closed.room.view(), '')
  await tick()
  assert.equal(closed.room.view(), '')
  const open = setup([{ open: true, myConsent: 'pending', partnerConsent: 'pending', caller: true, cursor: 0 }])
  open.room.view(); await tick()
  const html = open.room.view()
  assert.match(html, /Record your episode with &lt;Mia>/)
  assert.doesNotMatch(html, /<Mia>/)
  assert.match(html, /Join voice call/)
  assert.match(html, /Nothing is uploaded/)
})

test('recording needs both agreements and a connected call', async () => {
  const { room, calls, press } = setup([
    { open: true, myConsent: 'pending', partnerConsent: 'agree', caller: false, cursor: 3 },
    { open: true, myConsent: 'agree', partnerConsent: 'agree', caller: false, cursor: 3 },
  ])
  room.view(); await tick()
  assert.match(room.view(), /Agree to record/)
  press('agree'); await tick(); await tick()
  assert.deepEqual(calls.at(-1), ['room', 'agree'])
  const html = room.view()
  assert.match(html, /Take back my agreement/)
  // Not in the call yet: no record button at all
  assert.doesNotMatch(html, /data-room-action="record"/)
  assert.equal(room.call, 'idle')
  assert.equal(room.recording, 'off')
})

test('a missing recording-room RPC is reported and the room can be retried', async () => {
  const failure = Object.assign(new Error('Function not found'), { code: 'PGRST202' })
  const { room, press } = setup([failure, { open: true, myConsent: 'pending', partnerConsent: 'pending' }])
  room.view()
  await tick()
  assert.match(room.view(), /server is missing the recording-room update/)
  await press('retry-room')
  assert.match(room.view(), /Join voice call/)
})
