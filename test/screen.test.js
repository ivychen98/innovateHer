import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

const sources = await Promise.all(['data', 'resources', 'card', 'demo', 'i18n', 'live-api', 'brand-logo', 'app'].map(async name =>
  (await readFile(new URL('../src/' + name + '.js', import.meta.url), 'utf8'))
    .replace(/^import .*$/gm, '').replace(/^export /gm, '')))

function screen(hash, language = 'en', state) {
  const storage = new Map([['uw-language', language]])
  if (state) storage.set('uw-demo', JSON.stringify(state))
  const listeners = {}
  const hooks = { focus() {}, setAttribute() {}, addEventListener() {}, showModal() {} }
  const app = {
    innerHTML: '', querySelector: () => hooks, querySelectorAll: () => [],
    addEventListener: (type, listener) => { listeners[type] = listener },
  }
  const location = { hash }
  const document = { querySelector: () => app, documentElement: {} }
  vm.runInNewContext(sources.join(';\n'), {
    document, location, structuredClone,
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    window: { addEventListener: (type, listener) => { listeners[type] = listener } },
  })
  return { app, location, listeners, document }
}

test('the shared truncated account link still opens the login form', () => {
  for (const hash of ['#account', '#accoun']) {
    assert.match(screen(hash).app.innerHTML, /id="account-form"/)
  }
})

test('discovery preserves topic and region filters after visiting a detail route', () => {
  const { app, location, listeners } = screen('#discover', 'zh')
  assert.match(app.innerHTML, /为你推荐/)
  assert.match(app.innerHTML, /Lucía/)
  const chip = (filter, value) => ({ target: { closest: selector => selector === 'button[data-filter]' ? { dataset: { filter, value } } : null } })
  listeners.click(chip('topic', 'work'))
  assert.doesNotMatch(app.innerHTML, />Lucía<\/h3>/)
  location.hash = '#discover/mina'
  listeners.hashchange()
  assert.match(app.innerHTML, /卡片不做翻译/)
  location.hash = '#discover'
  listeners.hashchange()
  assert.match(app.innerHTML, /data-filter="topic" data-value="work" aria-pressed="true"/)
  listeners.click(chip('region', 'africa'))
  assert.match(app.innerHTML, /暂时没有符合偏好的伙伴/)
})

test('cards keep the author’s words and the support directory lists verified services', () => {
  const aiko = screen('#discover/aiko', 'zh')
  assert.match(aiko.app.innerHTML, /大学院/)
  assert.doesNotMatch(aiko.app.innerHTML, /英文回退|样例译文|data-retry-translation/)
  assert.match(aiko.app.innerHTML, /卡片不做翻译/)
  const support = screen('#support')
  assert.match(support.app.innerHTML, /42 verified services/)
  assert.match(support.app.innerHTML, /href="tel:131114"/)
  assert.match(support.app.innerHTML, /Verified Dec 13, 2026/)
  assert.match(support.app.innerHTML, /We never contact them for you/)
})

test('support filters narrow by country, language and type, and show the emergency number', () => {
  const { app, listeners } = screen('#support')
  const pick = (key, value) => listeners.change({ target: { dataset: { resource: key }, value, matches: () => false } })
  pick('region', 'au')
  assert.match(app.innerHTML, /Emergency <a href="tel:000">000<\/a>/)
  pick('region', 'cn')
  assert.match(app.innerHTML, /Police <a href="tel:110">110<\/a>.*Ambulance <a href="tel:120">120<\/a>/s)
  pick('region', 'au')
  assert.match(app.innerHTML, /2 verified services/)
  pick('type', 'situations')
  assert.match(app.innerHTML, /1800RESPECT/)
  assert.doesNotMatch(app.innerHTML, /Lifeline<\/h3>/)
  pick('region', 'vn'); pick('type', 'selfHelp')
  assert.match(app.innerHTML, /Nothing verified here yet/)
})

test('episode planning renders the shared topic, time zones and gated recording controls', () => {
  const episode = {
    status: 'planning', topic: { text: 'Living alone', confirmed: true },
    booking: { at: '2027-01-01T09:00:00Z', language: 'en', status: 'accepted' },
    outlines: { self: { text: 'Draft', submitted: true } },
  }
  const { app } = screen('#episodes', 'en', { exchanges: {}, gifts: {}, episodes: { mina: episode } })
  assert.match(app.innerHTML, /Living alone/)
  assert.match(app.innerHTML, /Australia\/Melbourne/)
  assert.match(app.innerHTML, /Asia\/Seoul/)
  assert.match(app.innerHTML, /data-episode-action="record" data-member="mina" disabled/)
})

test('interface switches to Traditional Chinese, Korean, Japanese, Spanish, Vietnamese and Hindi, with filled-in values', () => {
  const expected = { 'zh-Hant': '找一個可以聊聊的人。', ko: '함께 이야기할 사람을 찾아보세요.', ja: '話せる相手を見つけよう。', es: 'Encuentra a alguien con quien hablar.', vi: 'Tìm một người để trò chuyện.', hi: 'बात करने के लिए किसी को खोजें।' }
  for (const [code, heading] of Object.entries(expected)) {
    const { app } = screen('#discover', code)
    assert.ok(app.innerHTML.includes(heading), code)
  }
  assert.match(screen('#discover', 'ko').app.innerHTML, /데모 파트너 4명 표시 중/)
  assert.match(screen('#discover', 'es').app.innerHTML, /Mostrando 4 compañeras de demostración/)
  assert.match(screen('#discover', 'hi').app.innerHTML, /4 डेमो साथी दिख रही हैं/)
})

test('every card country has an emergency number on the support page', () => {
  const { app, listeners } = screen('#support')
  const countries = ['au','nz','us','ca','mx','br','cn','in','jp','kr','id','sg','th','vn','za','ke','ng','gb','fr','de','es']
  for (const code of countries) {
    listeners.change({ target: { dataset: { resource: 'region' }, value: code, matches: () => false } })
    assert.match(app.innerHTML, /class="sos">[^<]+<a href="tel:\d+">/, code)
  }
})
