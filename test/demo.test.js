import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freshDemo, loadDemo, sendExchange, replyExchange, inviteEpisode, episodeAction } from '../src/demo.js'
import { blankCard, validateCard } from '../src/card.js'

const partner = 'mina'
const profile = { name: '演示', bio: 'Example' }

function setUpEpisode() {
  const demo = freshDemo()
  sendExchange(demo, partner, profile)
  replyExchange(demo, partner, partner, 'accepted')
  inviteEpisode(demo, partner, 'self')
  const act = (actor, action, value) => episodeAction(demo, partner, actor, action, value)
  const episode = demo.episodes[partner]
  act(partner, 'accept')
  act('self', 'propose-topic', 'Living alone')
  act(partner, 'confirm-topic')
  return { act, demo, episode }
}

test('acceptance is restricted to the invited identity and to pending exchanges', () => {
  const demo = freshDemo()
  sendExchange(demo, partner, profile)
  replyExchange(demo, partner, 'lucia', 'accepted')
  assert.equal(demo.exchanges[partner].status, 'pending')
  sendExchange(demo, partner, { name: 'Duplicate profile' })
  assert.deepEqual(demo.exchanges[partner].profile, profile)
  replyExchange(demo, partner, 'self', 'withdrawn')
  const refreshed = loadDemo({ getItem: () => JSON.stringify(demo) })
  replyExchange(refreshed, partner, partner, 'accepted')
  assert.equal(refreshed.exchanges[partner].status, 'withdrawn')
})

test('decline leaves the card exchange closed and a gift cannot initiate co-creation', () => {
  const demo = freshDemo()
  demo.gifts[partner] = profile
  inviteEpisode(demo, partner, 'self')
  assert.equal(demo.episodes[partner], undefined)
  sendExchange(demo, partner, profile)
  replyExchange(demo, partner, partner, 'declined')
  inviteEpisode(demo, partner, 'self')
  assert.equal(demo.episodes[partner], undefined)
})

test('topic requires confirmation by the other participant', () => {
  const { act, episode } = setUpEpisode()
  act('self', 'propose-topic', 'Unilateral change')
  assert.equal(episode.topic.text, 'Living alone')
  assert.equal(episode.topic.confirmed, true)
})

test('booking and both outlines gate two distinct recording decisions', () => {
  const { act, episode } = setUpEpisode()
  const at = new Date(Date.now() + 86_400_000).toISOString()
  act('self', 'book', { at, language: 'en' })
  act('self', 'accept-booking')
  assert.equal(episode.booking.status, 'pending')
  act(partner, 'accept-booking')
  act('self', 'submit-outline', 'My outline')
  act('self', 'accept-recording')
  assert.equal(episode.recordingConsent, undefined)
  act(partner, 'submit-outline', 'My partner’s outline')
  act('self', 'accept-recording')
  act('self', 'record')
  assert.equal(episode.recorded, undefined)
  act(partner, 'cancel-booking')
  assert.equal(episode.booking.status, 'cancelled')
  assert.equal(episode.recordingConsent, undefined)
})

test('updates invalidate approvals and publication needs review for the current version', () => {
  const { act, episode } = setUpEpisode()
  act('self', 'book', { at: new Date(Date.now() + 86_400_000).toISOString(), language: 'en' })
  act(partner, 'accept-booking')
  act('self', 'submit-outline', 'A')
  act(partner, 'submit-outline', 'B')
  act('self', 'accept-recording')
  act(partner, 'accept-recording')
  act('self', 'record')
  assert.equal(episode.recorded, true)
  act('self', 'approve')
  act(partner, 'reject')
  act('self', 'publish')
  assert.equal(episode.review.published, undefined)
  act('self', 'revise')
  assert.deepEqual(episode.review, { version: 2, approvals: {} })
  act('self', 'approve')
  act(partner, 'approve')
  act('self', 'publish')
  assert.equal(episode.review.published, undefined)
  act('self', 'review')
  act('self', 'publish')
  assert.equal(episode.review.published, true)
})

test('card validation accepts multilingual nicknames and enforces required fields', () => {
  const card = { ...blankCard('zh'), name: '云'.repeat(30), place: ['au'], speech: ['zh', 'en'], gender: 'woman', email: 'demo@example.com' }
  assert.deepEqual(validateCard(card), [])
  assert.deepEqual(validateCard({ ...card, name: '云'.repeat(31), email: 'invalid' }), ['nameLength', 'emailFormat'])
  assert.deepEqual(validateCard(blankCard('en')), ['name', 'place', 'speech', 'gender', 'email'])
})
