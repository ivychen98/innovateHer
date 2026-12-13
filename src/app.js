import { liveDemo } from './live.js'
import { freshDemo, loadDemo, sendExchange, replyExchange, inviteEpisode, episodeAction, readyToRecord } from './demo.js'
import { blankCard, validateCard } from './card.js'
import { members, topics, regions, languages, languageNames } from './data.js'
import { dictionary } from './i18n.js'
const app = document.querySelector('#app')
const pages = {
  discover: ['Discover', '发现'],
  card: ['My card', '我的卡片'],
  episodes: ['Episodes', '播客'],
  support: ['Support', '支持'],
  live: ['Two-account demo', '双账号演示'],
}
let savedLanguage
try { savedLanguage = localStorage.getItem('uw-language') } catch {}
// Interface languages with full menus; the rest of the 15 card languages are listed as coming soon.
const interfaceLanguages = ['en', 'zh', 'zh-Hant', 'ko', 'ja', 'es', 'vi', 'hi']
let language = interfaceLanguages.includes(savedLanguage) ? savedLanguage : 'en'
let firstVisit = !interfaceLanguages.includes(savedLanguage)
let languageOpen = false
const patterns = {}
function translate(en) {
  const words = dictionary[language] || {}
  if (en in words) return words[en]
  patterns[language] ??= Object.entries(words).filter(([key]) => key.includes('{}')).map(([key, value]) =>
    [new RegExp('^' + key.split('{}').map(part => part.replace(/[.*+?^$()|[\]\\]/g, '\\$&')).join('(.+?)') + '$'), value])
  for (const [pattern, value] of patterns[language]) {
    const match = en.match(pattern)
    if (match) { let index = 1; return value.replace(/\{\}/g, () => match[index++]) }
  }
  return en
}
const t = (en, zh) => language === 'en' ? en : language === 'zh' ? zh : translate(en)

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]))
const storage = {
  getItem(key) { return localStorage.getItem(key) },
  setItem(key, value) { return localStorage.setItem(key, value) },
}
const demo = () => t('Demo member', '演示成员')
const tags = (ids, other) => '<div class="chips">' + ids.filter(id => topics[id]).map(id =>
  '<span class="tag">' + t(...topics[id]) + '</span>').join('') +
  (ids.includes('other') && other?.trim() ? '<span class="tag">' + esc(other.trim()) + '</span>' : '') + '</div>'
const memberCard = (member, detail = false) => `
  <article class="partner"><div class="avatar" aria-hidden="true">${member.name[0]}</div>
  <span class="badge">${demo()}</span><h${detail ? 1 : 3}>${esc(member.name)}</h${detail ? 1 : 3}>
  <p>${t(...member.place)}</p><small>${t('Speaks', '口语')} · ${member.speech.map(id => languages[id]).join(' · ')}</small>
  ${tags(member.topics)}
  <blockquote><small>${t('Original', '原文')} · ${languages[member.lang]}</small>
  <span lang="${member.lang}">${esc(member.bio)}</span></blockquote>
  ${detail ? translation(member) : `<div class="actions"><a class="button primary" href="#discover/${member.id}">${t('View card', '查看卡片')}</a></div>`}</article>
`

let retriedTranslation
function translation(member) {
  const translated = member.translations?.[language]
  if (member.lang === language) return ''
  if (!translated) {
    const fallback = member.translations?.en
    return `<p role="status">${retriedTranslation === member.id ?
      t('Still unavailable. The original is above.','翻译仍不可用，原文见上方。') :
      t('Translation unavailable. You can still read the original.','翻译暂不可用，仍可阅读原文。')}</p>
      ${fallback ? `<blockquote lang="en"><small>${t('English fallback · sample','英文回退 · 样例')}</small>${esc(fallback)}</blockquote>` : ''}
      <button data-retry-translation="${member.id}">${t('Try again','重试')}</button>`
  }
  return `<blockquote><small>${t('Sample translation','样例译文')} · ${languages[language]}</small>${esc(translated)}</blockquote>`
}

let topicFilter = ''
let regionFilter = ''
let preferences = {}
const times = { evenings: ['Weekday evenings','工作日晚上'], weekends: ['Weekends','周末'] }
const experiences = { similar: ['Similar','相似'], different: ['Different','不同'] }
const options = (dictionary, selected) => Object.entries(dictionary).map(([id, label]) =>
  `<option value="${id}"${id === selected ? ' selected' : ''}>${Array.isArray(label) ? t(...label) : label}</option>`).join('')
const pressed = (filter, value, current, label) =>
  `<button type="button" class="chip" data-filter="${filter}" data-value="${value}" aria-pressed="${current === value}">${label}</button>`
function filters() {
  return `<section class="panel"><div class="section-head"><div><span class="cap">${t('Preferences · optional','偏好 · 选填')}</span>
    <h2>${t('Find partners your way', '按你的偏好找伙伴')}</h2></div>
    <small>${t('Browse first. Add preferences whenever you like.','可以先浏览，随时再加偏好。')}</small></div>
    <div role="group" aria-labelledby="topic-label"><p class="label" id="topic-label">${t('Topics I’d like to talk about', '想聊的话题')}</p>
    <div class="chips">${Object.entries(topics).map(([id, label]) => pressed('topic', id, topicFilter, t(...label))).join('')}</div></div>
    <div role="group" aria-labelledby="region-label"><p class="label" id="region-label">${t('Regions I’d like to meet', '想认识的地区')}</p>
    <div class="seg">${pressed('region', '', regionFilter, t('Any region','不限地区'))}${pressed('region', 'unsure', regionFilter, t('Not sure yet','还没想好'))}
    ${Object.entries(regions).map(([id, label]) => pressed('region', id, regionFilter, t(...label))).join('')}</div></div>
    <details${Object.values(preferences).some(Boolean) ? ' open' : ''}><summary>${t('More partner preferences', '更多伙伴偏好')} <small>${t('All optional','均为选填')}</small></summary>
    <form id="preferences"><div class="grid">
    ${[['speech',t('Chat language','对话语言'),languages], ['time',t('When I’m free','可用时间'),times], ['experience',t('Experiences','经历'),experiences]].map(([key,label,values]) =>
      `<label>${label}<select name="${key}"><option value="">${t('No preference','无偏好')}</option>${options(values,preferences[key])}</select></label>`).join('')}
    </div><p class="note">${t('Interface language and chat language are separate. We never guess how well you speak from your settings.','界面语言和对话语言相互独立，我们不会根据设置推测你的语言水平。')}</p>
    <button class="blue">${t('Update recommendations','更新推荐')}</button></form></details>
    <div class="actions"><button data-clear>${t('Clear all','清除全部')}</button>
    <small class="count" role="status">${t(`Showing ${results().length} demo partners`,`显示 ${results().length} 位演示伙伴`)}</small></div></section>`
}
function results() {
  return members.filter(member => (!topicFilter || member.topics.includes(topicFilter)) &&
    (!regionFilter || regionFilter === 'unsure' || member.region === regionFilter) &&
    (!preferences.speech || member.speech.includes(preferences.speech)) &&
    (!preferences.time || member.time === preferences.time) &&
    (!preferences.experience || member.experience === preferences.experience))
}
let demoState = loadDemo(storage)
let actor = 'self'
let demoError = false
function updateDemo(change) {
  const updated = loadDemo(storage)
  change(updated)
  try {
    localStorage.setItem('uw-demo', JSON.stringify(updated))
    demoState = updated
    demoError = false
  } catch { demoError = true }
  render()
}
const statuses = {
  pending: ['Waiting for a reply','等待回应'], accepted: ['Cards exchanged','已交换卡片'],
  declined: ['Declined','已拒绝'], withdrawn: ['Withdrawn','已撤回'], cancelled: ['Cancelled','已取消'], confirmed: ['Confirmed','已确认'],
}
function inbox() {
  const items = members.filter(member => demoState.exchanges[member.id] && (actor === 'self' || actor === member.id))
  const gifts = giftInbox()
  return `<h1>${t('Demo inbox','演示收件箱')}</h1>${items.length || gifts ?
    items.map(member => inboxItem(member)).join('') + gifts : `<p>${t('No invitations yet.','暂无邀请。')}</p>`}`
}
function giftInbox() {
  return members.filter(member => demoState.gifts[member.id] && (actor === 'self' || actor === member.id)).map(member =>
    `<section class="panel"><h2>${t('Demo card gift','演示赠卡')} · ${esc(member.name)}</h2>
    ${actor === member.id ? `<details><summary>${t('View gift','查看赠卡')}</summary>${sharedCard(demoState.gifts[member.id])}</details>` :
    `<p>${t('Demo gift sent','演示赠卡已送出')}</p>`}</section>`).join('')
}
function inboxItem(member) {
  const exchange = demoState.exchanges[member.id]
  return `<section class="panel"><h2>${esc(member.name)}</h2>
    <p>${t(...statuses[exchange.status])}</p>
    ${actor === member.id && ['pending','accepted'].includes(exchange.status) ? sharedCard(exchange.profile, exchange.status === 'accepted') : ''}
    ${actor === member.id && exchange.status === 'pending' ? `<p>${t('Your demo card will be shared with A.','你的演示卡片会分享给 A。')}</p>
    ${memberCard(member)}<button class="primary" data-exchange-response="accepted" data-member="${member.id}">${t('Accept & share my card','接受并分享我的卡片')}</button>
    <button data-exchange-response="declined" data-member="${member.id}">${t('Not now','暂时不了')}</button>` : ''}
    ${actor === 'self' && exchange.status === 'pending' ? `<button data-exchange-response="withdrawn" data-member="${member.id}">${t('Withdraw invitation','撤回邀请')}</button>` : ''}
    ${actor === 'self' && exchange.status === 'accepted' ?
      memberCard(member) + `<p>${t('Availability','可用时间')} · ${t(...times[member.time])}</p><button data-invite-episode="${member.id}">${t('Invite to co-create','邀请共创')}</button>` : ''}</section>`
}
let pendingMember
let pendingAction
function exchangePanel(member) {
  if (actor !== 'self') return ''
  const gift = `<button data-start-gift="${member.id}" ${demoState.gifts[member.id] ? 'disabled' : ''}>${t('Send a card','送卡片')}</button>`
  const exchange = demoState.exchanges[member.id]
  if (exchange && ['pending','accepted'].includes(exchange.status)) {
    return `<section class="panel"><h2>${t(...statuses[exchange.status])}</h2>
    <a href="#inbox">${t('Open demo inbox','打开演示收件箱')}</a> ${gift}</section>`
  }
  return `<section class="panel"><h2>${t('Exchange cards','交换卡片')}</h2>
    <p>${t('Choose what to share before sending a demo invitation.', '发出演示邀请前，先确认要分享的资料。')}</p>
    <button class="primary" data-start-exchange="${member.id}">${t('Exchange cards','交换卡片')}</button> ${gift}</section>`
}
function confirmExchange(member) {
  return `<p><a href="#discover/${member.id}">${t('Back to card','返回卡片')}</a></p>
    <h1>${t('Exchange cards with','与这位伙伴交换卡片')} ${esc(member.name)}</h1>
    ${sharedCard(confirmedCard)}<button class="primary" data-send-exchange="${member.id}">${t('Send demo invitation','发出演示邀请')}</button>`
}
function discovery(id, step) {
  if (id) {
    const member = members.find(candidate => candidate.id === id)
    if (member && step === 'gift' && confirmedCard && actor === 'self') {
      return `<p><a href="#discover/${member.id}">${t('Back to card','返回卡片')}</a></p>
      <h1>${t('Send a demo card to','送出演示卡片给')} ${esc(member.name)}</h1>
      ${sharedCard(confirmedCard)}<button class="primary" data-send-gift="${member.id}">${t('Confirm demo gift','确认演示赠卡')}</button>`
    }
    if (member && actor === 'self' && step === 'exchange' && confirmedCard) return confirmExchange(member)
    return `<p><a href="#discover">${t('Back to Discover', '返回发现')}</a></p>` +
      (member ? memberCard(member, true) + exchangePanel(member) : `<h1>${t('Card unavailable', '卡片暂不可用')}</h1>`)
  }
  const matches = results()
  return `<section class="hero"><h1>${t('Find someone to talk with.', '找一个可以聊聊的人。')}</h1>
    <p>${t('Meet women across regions and find a partner to co-create a podcast.', '认识来自不同地区的女性，找一位可以一起制作播客的伙伴。')}</p>
    <div class="actions"><a class="button primary" href="#live">${t('Try the two-account demo','体验双账号演示')}</a>
    <small>${t('Two real test accounts go from an exchange request to starting co-creation.','两个真实测试账号从交换请求走到开始共创。')}</small></div></section>
    ${filters()}<h2 id="results-title" tabindex="-1">${t('Recommended for you', '为你推荐')}</h2>
    <p class="muted">${t('Browse demo cards before creating your own.', '可以先浏览演示成员，再填写自己的卡片。')}</p>
    <div class="grid">${matches.length ? matches.map(member => memberCard(member)).join('') :
      `<section class="panel"><h3>${t('No partners match yet', '暂时没有符合偏好的伙伴')}</h3>
      <button data-clear>${t('Clear filters', '清除筛选')}</button></section>`}</div>`
}

let card = blankCard(language)
let errors = []
let cardNotice = ''
let confirmedCard
try { confirmedCard = JSON.parse(localStorage.getItem('uw-confirmed-card')) } catch {}
try {
  const saved = JSON.parse(localStorage.getItem('uw-card'))
  if (saved) card = { ...card, ...saved }
  for (const key of ['place', 'speech']) if (!Array.isArray(card[key])) card[key] = []
} catch {}
function saveCard() {
  try {
    localStorage.setItem('uw-card', JSON.stringify(card))
    cardNotice = 'saved'
    return true
  } catch {
    cardNotice = 'failed'
    return false
  }
}
const labels = {
  name: ['Name or nickname','昵称'], place: ['Regions','地区'], speech: ['Languages I speak','会说的语言'],
  gender: ['Gender','性别'], email: ['Email','邮箱'], bio: ['A few words about me','自我介绍'],
  availability: ['When I’m usually free','通常空闲的时间'],
  nameLength: ['Use at most 30 characters for your nickname.','昵称最多 30 个字符。'],
  emailFormat: ['Enter a valid email address.','请输入有效邮箱。'],
  bioLength: ['Use at most 200 characters for your introduction.','自我介绍最多 200 个字符。'],
}
const listOf = (value, label, other) => Array.isArray(value) ? [...value.map(label),
  value.includes('other') ? (other || '').trim() : ''].filter(Boolean).join(t(', ', '、')) : value || ''
const placeText = (value, other) => listOf(value, id => countries[id] ? t(...countries[id]) : '', other)
const speechText = (value, other) => { const text = listOf(value, id => languages[id] || '', other); return text ? t('Speaks ','口语 ') + text : '' }
function sharedCard(profile, includeAvailability = false) {
  return `<article class="partner"><span class="avatar mine" aria-hidden="true"></span><h2>${esc(profile.name)}</h2>
    <p>${[placeText(profile.place, profile.placeOther), speechText(profile.speech, profile.speechOther)].filter(Boolean).map(esc).join(' · ')}</p>${tags(profile.topics, profile.otherTopic)}
    ${profile.bio ? `<blockquote><small>${t('Original','原文')} · ${languages[profile.lang]}</small>
    <span lang="${profile.lang}">${esc(profile.bio)}</span></blockquote>` : ''}
    ${includeAvailability && profile.availability ? `<p>${t('Availability','可用时间')} · ${esc(profile.availability)}</p>` : ''}</article>`
}
function cardPreview() {
  return `<div class="hero"><h1>${t('How partners see you','伙伴看到的卡片')}</h1>
    <p>${t('Check what partners will see before you confirm.','确认之前，看看伙伴会看到什么。')}</p></div><div class="preview-wrap">
    ${sharedCard(card)}${card.availability ? `<p>${t('Visible after exchange','交换后可见')} · ${esc(card.availability)}</p>` : ''}<div class="actions"><a class="button" href="#card">${t('Edit','继续编辑')}</a>
    <button class="primary" data-confirm-card>${t('Confirm my card','确认卡片')}</button></div>
    <p class="note">${t('Your email is never shown on your card.','你的邮箱不会显示在卡片上。')}</p></div>`
}
const hints = {
  name: ['What should partners call you? Any language.','伙伴怎么称呼你？任何语言都可以。'],
  place: ['Choose one or more places you want to show. We don’t use your location.','选择一个或多个你愿意展示的地方，我们不会读取你的定位。'],
  speech: ['Choose every language you’re happy to talk in.','选择所有你愿意用来交流的语言。'],
  gender: ['Women, trans women and anyone who identifies as a woman are welcome.','欢迎女性、跨性别女性以及所有认同自己为女性的人。'],
  email: ['Used only for your account. Never shown to partners.','只用于你的账号，不会展示给伙伴。'],
  bio: ['Share only what you’re comfortable with. We won’t add anything.','只写你愿意分享的内容，我们不会替你添加。'],
  availability: ['Shared only after you exchange cards.','交换卡片后才会显示。'],
}
function livePreview() {
  return `<span class="cap">${t('Live preview','实时预览')}</span><h2>${t('How partners see you','伙伴看到的卡片')}</h2>
    ${card.name || card.bio ? sharedCard(card) : `<p class="note">${t('Your card appears here as you type.','填写时，卡片会显示在这里。')}</p>`}
    <p class="note">${t('Viewers who use another language will also see a labelled translation under your original words.','使用其他语言的查看者，会在你的原文下方看到标注过的译文。')}</p>`
}
const otherHints = {
  place: [['Your own place · optional','其他地区 · 选填'],['For example: Hong Kong, or a city','例如：香港，或某个城市']],
  speech: [['Other languages · optional','其他语言 · 选填'],['For example: Cantonese, Tagalog','例如：粤语、他加禄语']],
}
function choices(key, items, required, label) {
  const other = card[key].includes('other')
  return `<fieldset ${errors.includes(key) ? 'aria-invalid="true"' : ''}><legend>${t(...labels[key])} ${required}</legend>
    <div class="chips">${Object.entries(items).map(([id, value]) => `<label><input type="checkbox" name="${key}" value="${id}" ${card[key].includes(id) ? 'checked' : ''}> <span${key === 'speech' ? ` lang="${id}"` : ''}>${label(value)}</span></label>`).join('')}
    <label><input type="checkbox" name="${key}" value="other" ${other ? 'checked' : ''}> ${t('Other','其他')}</label></div>
    <label id="${key}-other" ${other ? '' : 'hidden'}>${t(...otherHints[key][0])}
    <input name="${key}Other" maxlength="40" value="${esc(card[key + 'Other'])}" placeholder="${t(...otherHints[key][1])}"></label>
    <small>${t(...hints[key])}</small></fieldset>`
}
function cardForm() {
  const required = `<span class="req">${t('Required','必填')}</span>`
  const field = (key, type = 'text', extra = '') => `<label>${t(...labels[key])} ${extra}
    <input name="${key}" type="${type}" value="${esc(card[key])}" ${errors.includes(key) ? 'aria-invalid="true"' : ''}>
    <small>${t(...hints[key])}${key === 'name' ? ` <span data-count="name">${[...(card.name || '')].length} / 30</span>` : ''}</small></label>`
  return `<div class="hero"><h1>${t('Your card','我的卡片')}</h1>
    <p>${t('Saved as a draft on this device. Nothing is sent until you choose to.','草稿保存在此设备上，在你主动选择之前不会发送任何内容。')}</p></div>
    <div class="two card-layout"><section class="panel">
    <div class="section-head"><span class="cap">${t('Personal info card · Form','个人卡片 · 表单')}</span>
    ${confirmedCard ? `<span class="badge">${t('Confirmed card available','已确认的卡片可供使用')}</span>` : ''}</div>
    <p class="note">${t('Demo only. Use a fictional email and details.', '仅供演示。请填写虚构邮箱及资料。')}</p>
    ${errors.length ? `<ul role="alert" class="error">${errors.map(key => `<li>${key.endsWith('Length') || key === 'emailFormat' ?
      t(...labels[key]) : t('Required: ','必填：') + t(...labels[key])}</li>`).join('')}</ul>` : ''}
    ${cardNotice ? `<p role="status">${cardNotice === 'saved' ? t('Draft saved on this device.','草稿已保存在此设备。') : t('Couldn’t save. Your entries are still here. Try again.','保存失败，输入已保留。请重试。')}</p>` : ''}
    <form id="my-card" novalidate>
    ${field('name','text',required)}
    ${choices('place', countries, required, value => t(...value))}
    ${choices('speech', languages, required, value => value)}
    <label>${t(...labels.gender)} ${required}<select name="gender" ${errors.includes('gender') ? 'aria-invalid="true"' : ''}><option value="">${t('Choose','请选择')}</option>
    ${options({ woman: ['Woman','女性'], trans: ['Trans woman','跨性别女性'], identity: ['I identify as a woman','我认同为女性'] },card.gender)}</select>
    <small>${t(...hints.gender)}</small></label>
    ${field('email','email',required)}
    <p class="divider"><span>${t('Optional','选填')}</span></p>
    <fieldset><legend>${t('Topics I’d like to talk about','想聊的话题')}</legend><div class="chips">
    ${Object.entries(topics).map(([key,label]) => `<label><input type="checkbox" name="topics" value="${key}" ${card.topics.includes(key) ? 'checked' : ''}> ${t(...label)}</label>`).join('')}
    <label><input type="checkbox" name="topics" value="other" ${card.topics.includes('other') ? 'checked' : ''}> ${t('Other','其他')}</label></div>
    <label id="other-topic" ${card.topics.includes('other') ? '' : 'hidden'}>${t('Your own topic · optional','你的话题 · 选填')}
    <input name="otherTopic" maxlength="40" value="${esc(card.otherTopic)}" placeholder="${t('For example: Returning to study','例如：重返校园')}"></label></fieldset>
    <label>${t(...labels.bio)}<textarea name="bio">${esc(card.bio)}</textarea>
    <small>${t(...hints.bio)} <span data-count="bio">${[...(card.bio || '')].length} / 200</span></small></label>
    <label>${t('Original language','原文语言')}<select name="lang">${options(languages,card.lang)}</select></label>
    ${field('availability')}
    <div class="actions"><button class="primary">${t('Preview my card','预览卡片')}</button>
    <button value="save">${t('Save draft','保存草稿')}</button></div></form></section>
    <aside class="panel preview-panel" id="card-preview" aria-live="polite">${livePreview()}</aside></div>`
}

function captureCard(form) {
  const values = new FormData(form)
  card = { ...card, ...Object.fromEntries(values), topics: values.getAll('topics'), place: values.getAll('place'), speech: values.getAll('speech') }
}

function episodes() {
  const entries = members.filter(member => demoState.episodes[member.id] && (actor === 'self' || actor === member.id))
  return `<h1>${t('Demo episodes','演示播客')}</h1>${entries.length ?
    entries.map(member => episodeCard(member, demoState.episodes[member.id])).join('') :
    `<p>${t('Episode invitations appear after a card exchange.','交换卡片后可发出播客邀请。')}</p>`}`
}
const episodeButton = (member, action, label, disabled = false) =>
  `<button data-episode-action="${action}" data-member="${member.id}" ${disabled ? 'disabled' : ''}>${label}</button>`
function episodeCard(member, episode) {
  let content
  if (episode.status === 'pending') {
    content = `<p>${t('Co-creation invitation · pending','共创邀请 · 待回应')}</p>` +
      (actor === member.id ? `<div class="actions">
      ${episodeButton(member,'accept',t('Yes, let’s plan','好，一起筹备'))}
      ${episodeButton(member,'decline',t('Not now','暂时不了'))}</div>` : '')
  } else if (episode.status === 'planning') {
    content = planning(member, episode)
  } else {
    content = `<p>${t('Co-creation declined. You can keep browsing.','共创邀请已拒绝，可以继续浏览。')}</p>`
  }
  return `<section class="panel"><h2>${esc(member.name)}</h2>${content}</section>`
}
const episodeForm = (member, action, fields, button) =>
  `<form data-episode-form="${action}" data-member="${member.id}">${fields}<button class="primary">${button}</button></form>`
const outlinePrompt = () => t('What does a day in your life look like?','你的一天是什么样？')
function outline(member, episode) {
  const draft = episode.outlines?.[actor]
  return `<h3>${t('Episode outline','本期提纲')}</h3>
    <p>${['self', member.id].map(id => (id === 'self' ? 'A' : member.name) + ' · ' +
      (episode.outlines?.[id]?.submitted ? t('Submitted','已提交') : t('Editing','编辑中'))).join(' / ')}</p>
    <form data-episode-form="save-outline" data-member="${member.id}">
      <label>${outlinePrompt()}<textarea name="value" maxlength="2400">${esc(draft?.text)}</textarea></label>
      <button value="save-outline">${t('Save outline draft','保存提纲草稿')}</button>
      <button value="submit-outline" class="primary">${t('Submit outline','提交提纲')}</button></form>`
}
function booking(member, episode) {
  const request = episode.booking
  const displayTime = (instant, zone) => new Intl.DateTimeFormat(t('en-AU','zh-CN'), {
    dateStyle: 'medium', timeStyle: 'short', timeZone: zone,
  }).format(new Date(instant))
  const displayPair = instant => 'A · ' + displayTime(instant,'Australia/Melbourne') + ' / ' +
    member.name + ' · ' + displayTime(instant,member.zone)
  const slots = [1, 2, 3].map(day => {
    const date = new Date()
    date.setUTCDate(date.getUTCDate() + day)
    date.setUTCHours(9, 0, 0, 0)
    return date.toISOString()
  })
  return `<h3>${t('Demo booking','演示预约')}</h3>
    <p class="muted">A · Australia/Melbourne / ${esc(member.name)} · ${member.zone}</p>
    ${request ? `<p>${displayPair(request.at)} · ${languages[request.language]} · ${t(...statuses[request.status === 'accepted' ? 'confirmed' : request.status])}</p>` : ''}
    ${actor === member.id && request?.status === 'pending' ? `<div class="actions">
      ${episodeButton(member,'accept-booking',t('Accept time','接受时段'))}
      ${episodeButton(member,'decline-booking',t('Decline time','拒绝时段'))}</div>` : ''}
    ${request?.status === 'accepted' ? episodeButton(member,'cancel-booking',t('Cancel demo booking','取消演示预约')) : ''}
    ${actor === 'self' && (!request || ['cancelled','declined'].includes(request.status)) ?
      episodeForm(member,'book',`<label>${t('Time slot','时段')}<select name="at">${slots.map(instant =>
      `<option value="${instant}">${displayPair(instant)}</option>`).join('')}</select></label>
      <label>${t('Conversation language','对话语言')}<select name="language">${options(Object.fromEntries(
      member.speech.map(id => [id,languages[id]])), '')}</select></label>`,t('Send demo booking request','发出演示预约请求')) : ''}`
}
function recording(member, episode) {
  const enabled = readyToRecord(episode, member.id)
  const choices = episode.recordingConsent || {}
  const both = ['self', member.id].every(id => choices[id] === true)
  return `<h3>${t('Demo recording','演示录音')}</h3>
    ${episode.recorded ? `<p>${t('Demo recording complete. No microphone was used.','演示录音已完成，未使用麦克风。')}</p>` :
    `<p>${enabled ? ['self', member.id].map(id => (id === 'self' ? 'A' : member.name) + ' · ' +
      (choices[id] === true ? t('Agreed','已同意') : choices[id] === false ? t('Declined','已拒绝') : t('Pending','待确认'))).join(' / ') :
      t('Confirm a time and submit both outlines first.','请先确认预约并提交双方提纲。')}</p>
    <div class="actions">
    ${episodeButton(member,'accept-recording',t('Agree to demo recording','同意演示录音'),!enabled)}
    ${episodeButton(member,'decline-recording',t('Decline recording','拒绝录音'),!enabled)}
    ${episodeButton(member,'record',t('Start demo recording','开始演示录音'),!enabled || !both)}</div>`}`
}
function publishing(member, episode) {
  const review = episode.review
  if (!review) return ''
  if (review.published) return `<p role="status" class="badge">${t('Demo published','演示发布完成')} · v${review.version}</p>`
  const both = ['self', member.id].every(id => review.approvals[id] === true)
  return `<h3>${t('Review the demo episode','审阅演示播客')} · v${review.version}</h3>
    <blockquote>${esc(episode.topic.text)}<small>${t('Sample edit · transcript excerpt','示例剪辑 · 文字节选')}</small>
    ${review.version % 2 ?
      t('Let’s start with what a day in your life looks like.','我们先聊聊，你的一天是什么样？') :
      t('What surprised you about hearing someone else’s story?', '听到对方的故事后，什么让你意外？')}</blockquote>
    <p>${['self', member.id].map(id => (id === 'self' ? 'A' : member.name) + ' · ' +
      (review.approvals[id] === true ? t('Approved','已批准') : review.approvals[id] === false ?
        t('Declined','已拒绝') : t('Pending','待确认'))).join(' / ')}</p>
    <div class="actions">
    ${episodeButton(member,'revise',t('Create revised sample','更新示例版本'))}
    ${episodeButton(member,'approve',t('Approve this version','批准此版本'))}
    ${episodeButton(member,'reject',t('Decline publication','拒绝发布'))}
    ${episodeButton(member,'review', review.checked ? t('Demo review passed','演示审核已通过') : t('Run demo review','执行演示审核'),!both || review.checked)}
    ${episodeButton(member,'publish',t('Publish demo','演示发布'),!both || !review.checked)}</div>`
}
function episodeProgress(member, episode) {
  const stage = episode.review?.published ? 7 : episode.recorded ? 6 :
    episode.booking?.status === 'accepted' && readyToRecord(episode, member.id) ? 5 :
    ['accepted','pending'].includes(episode.booking?.status) ? 4 : episode.topic?.confirmed ? 3 : 2
  const steps = [
    t('Cards exchanged','已交换卡片'), t('Agree to co-create','确认共创'), t('Pick a topic','共同选题'),
    t('Write outlines','准备提纲'), t('Book a time','预约'), t('Agree to record','确认录音'),
    t('Review & approve','审阅与批准'), t('Demo publication','演示发布'),
  ]
  return `<ol class="stepper" aria-label="${t('Episode progress','播客进度')}">${steps.map((label,i) =>
    `<li class="tag" ${i === stage ? 'aria-current="step"' : ''}>${label}</li>`).join('')}</ol>`
}
function planning(member, episode) {
  const topic = episode.topic
  return `${episodeProgress(member, episode)}<h3>${t('Pick this episode’s topic together','共同确定本期话题')}</h3>
    ${topic ? `<p>${esc(topic.text)} · ${topic.confirmed ? t('Both agreed','双方已同意') : t('Proposed','已提议')}</p>` : ''}
    ${topic && !topic.confirmed && topic.proposer !== actor ? episodeButton(member,'confirm-topic',t('Confirm topic','确认话题')) : ''}
    ${topic?.confirmed ? outline(member, episode) + booking(member, episode) + recording(member, episode) + publishing(member, episode) : episodeForm(member,'propose-topic',
      `<label>${t('Episode topic','本期话题')}<input required maxlength="100" name="value"></label>`,
      t('Suggest topic','提议话题'))}`
}

function preserveFormValues() {
  return Array.from(app.querySelectorAll('form')).map(form => {
    const fields = Array.from(form.elements).filter(field => field.name && !['submit','button'].includes(field.type))
    return { fields: fields.map(field => ({ name: field.name, value: field.value, checked: field.checked })),
      details: form.closest('details')?.open }
  })
}
function restoreFormValues(forms) {
  Array.from(app.querySelectorAll('form')).forEach((form, index) => {
    const previous = forms[index]
    if (!previous) return
    const fields = Array.from(form.elements).filter(field => field.name && !['submit','button'].includes(field.type))
    fields.forEach((field, position) => {
      const value = previous.fields[position]
      if (value?.name !== field.name || (field.name === 'lang' && !savedLanguage)) return
      if (field.type === 'checkbox') field.checked = value.checked
      else field.value = value.value
    })
    if (previous.details) form.closest('details').open = true
  })
}

let resourceFilters = {}
const countries = {
  au: ['Australia','澳大利亚'], nz: ['New Zealand','新西兰'], us: ['United States','美国'], ca: ['Canada','加拿大'],
  mx: ['Mexico','墨西哥'], br: ['Brazil','巴西'], cn: ['China','中国'], in: ['India','印度'], jp: ['Japan','日本'],
  kr: ['South Korea','韩国'], id: ['Indonesia','印度尼西亚'], sg: ['Singapore','新加坡'], th: ['Thailand','泰国'],
  vn: ['Vietnam','越南'], za: ['South Africa','南非'], ke: ['Kenya','肯尼亚'], ng: ['Nigeria','尼日利亚'],
  gb: ['United Kingdom','英国'], fr: ['France','法国'], de: ['Germany','德国'], es: ['Spain','西班牙'],
}
const resourceTypes = { community: ['Community','社群'], selfHelp: ['Self-help','自助'],
  professional: ['Professional','专业服务'], situations: ['Specific situations','特定处境'] }
function support() {
  return `<section class="hero"><h1>${t('Support near you','查找地区支持资源')}</h1>
    <p>${t('Choose the area, language and type of support you want to explore.','自主选择想查找的地区、语言与资源类型。')}</p></section>
    <section class="panel"><div class="grid">
    ${[['region', t('Region','地区'),countries],['language',t('Language','语言'),languages],['type',t('Type','类型'),resourceTypes]].map(([key,label,items]) =>
      `<label>${label}<select data-resource="${key}"><option value="">${t('Any','不限')}</option>
      ${options(items,resourceFilters[key])}</select></label>`).join('')}</div></section>
    <section class="panel" role="status"><h2>${t('Nothing verified here yet','此筛选范围内暂无已核验资源')}</h2>
    <p>${t('The demo directory currently has no verified listings. You can try other filters.','演示目录目前没有已核验条目，可以更换筛选。')}</p></section>`
}

let live
function render() {
  const [route = 'discover', id, step] = (location.hash.slice(1) || 'discover').split('/')
  if (route === 'live') live ??= liveDemo(app, { t, escape: esc, render })
  const content = route === 'live' ? live.view() : route === 'discover'
    ? discovery(id, step)
    : route === 'episodes' ? episodes()
    : route === 'support' ? support()
    : route === 'inbox' ? inbox()
    : route === 'card' ? (id === 'preview' ? cardPreview() : cardForm())
    : '<h1>' + t(...(pages[route] || ['Page not found', '找不到页面'])) + '</h1>'
  document.documentElement.lang = { zh: 'zh-Hans', 'zh-Hant': 'zh-Hant' }[language] || language
  app.innerHTML = `
    <header><div class="bar"><a class="brand" href="#discover">Unburwomen</a>
    <nav aria-label="${t('Main navigation', '主导航')}">${Object.entries(pages).map(([id,label]) =>
      '<a href="#' + id + '"' + (id === route ? ' aria-current="page"' : '') + '>' + t(...label) + '</a>').join('')}</nav><button data-open-language aria-haspopup="dialog" aria-label="${t('Change language','切换语言')}">🌐 <span lang="${language}">${languages[language]}</span></button></div></header>
    <main id="main">${['inbox','episodes','card'].includes(route) ? `<aside class="panel actions" aria-label="${t('Demo controls','演示控制')}">
    <span class="badge">${t('Local demo','本地演示')}</span>
    <label>${t('Act as','当前身份')} <select data-actor>${options({ self: ['A · You','A · 你'], ...Object.fromEntries(members.map(member => [member.id, 'B · ' + member.name])) },actor)}</select></label>
    <a class="button" href="#inbox">${t('Inbox','收件箱')}</a>
    <button data-reset-demo>${t('Reset demo activity','重置演示活动')}</button></aside>` : ''}
    ${demoError ? `<p role="alert">${t('Could not save. Try again.','保存失败，请重试。')}</p>` : ''}${content}</main><footer><div class="section-head"><div><strong>Unburwomen</strong><p class="slogan">${t('Mental health support without borders.','让心理健康帮助无国界。')}</p></div>
    <a href="#support">${t('Support resources','支持资源')}</a></div>
    <small>${t('A place to meet and talk. For counselling or urgent help, reach a local service.','这里提供认识伙伴与交流的空间。如需咨询或紧急援助，请联系当地服务。')}</small></footer>
    <dialog aria-labelledby="language-title"><div class="who"><span class="orb lav md" aria-hidden="true"></span><div>
    <span class="cap">${firstVisit ? 'First visit · 首次访问' : t('Language','语言')}</span>
    <h2 id="language-title">${firstVisit ? 'Choose your language · 选择语言' : t('Choose your language','选择语言')}</h2></div></div>
    <p class="note">${firstVisit ? 'Used for menus, guidance and buttons. Cards always keep the language their owner wrote them in. · 用于菜单、提示和按钮。卡片始终保留作者原文。'
      : t('Used for menus, guidance and buttons. Cards always keep the language their owner wrote them in.','用于菜单、提示和按钮。卡片始终保留作者原文。')}</p>
    <div class="lang-grid">${[...interfaceLanguages, ...Object.keys(languages).filter(id => !interfaceLanguages.includes(id))].map(id => [id, languages[id]]).map(([id, name], index) => {
      const ready = interfaceLanguages.includes(id)
      return `${index === interfaceLanguages.length ? `<p class="lang-soon">${firstVisit ? 'Coming soon · 即将支持' : t('Coming soon','即将支持')}</p>` : ''}<button data-language="${id}" aria-pressed="${!firstVisit && language === id}" ${ready ? '' : 'disabled'}>
      <strong lang="${id}">${name}</strong><small>${firstVisit ? languageNames[id][0] : t(...languageNames[id])}</small></button>` }).join('')}</div>
    <p class="note">${firstVisit ? 'Menus are available in English, 简体中文, 繁體中文, 한국어, 日本語, Español, Tiếng Việt and हिन्दी for now. Other languages are coming soon. · 目前菜单支持 English、简体中文、繁體中文、한국어、日本語、Español、Tiếng Việt 和 हिन्दी，其他语言即将支持。'
      : t('Menus are available in English, 简体中文, 繁體中文, 한국어, 日本語, Español, Tiếng Việt and हिन्दी for now. Other languages are coming soon.','目前菜单支持 English、简体中文、繁體中文、한국어、日本語、Español、Tiếng Việt 和 हिन्दी，其他语言即将支持。')}</p>
    ${!['en','zh'].includes(language) ? `<p class="note">${t('Machine translated, awaiting review by native speakers.','机器翻译，待母语者校对。')}</p>` : ''}
    ${firstVisit ? '' : `<div class="actions"><button data-close-language>${t('Close','关闭')}</button></div>`}</dialog>
  `
  if (firstVisit || languageOpen) {
    const dialog = app.querySelector('dialog')
    dialog.addEventListener('cancel', event => {
      event.preventDefault()
      if (!firstVisit) { languageOpen = false; render() }
    })
    dialog.showModal()
  }
}

app.addEventListener('click', event => {
  const chip = event.target.closest('button[data-filter]')
  if (chip) {
    const { filter, value } = chip.dataset
    if (filter === 'topic') topicFilter = topicFilter === value ? '' : value
    if (filter === 'region') regionFilter = value
    render()
    app.querySelector(`[data-filter="${filter}"][data-value="${value}"]`)?.focus()
    return
  }
  if (event.target.closest('[data-reset-demo]') && confirm(t('Reset invitations and episode progress?','重置邀请和播客进度？'))) {
    updateDemo(state => Object.assign(state, freshDemo()))
  }
  const episodeControl = event.target.closest('[data-episode-action]')
  if (episodeControl) {
    updateDemo(state => episodeAction(state, episodeControl.dataset.member, actor, episodeControl.dataset.episodeAction))
  }
  const invitation = event.target.closest('[data-invite-episode]')
  if (invitation) {
    updateDemo(state => inviteEpisode(state, invitation.dataset.inviteEpisode, actor))
    if (!demoError) location.hash = 'episodes'
  }
  const reply = event.target.closest('[data-exchange-response]')
  if (reply) updateDemo(state => replyExchange(state, reply.dataset.member, actor, reply.dataset.exchangeResponse))
  const send = event.target.closest('[data-send-exchange]')
  if (send && actor === 'self' && confirmedCard) {
    updateDemo(state => sendExchange(state, send.dataset.sendExchange, confirmedCard))
    if (!demoError) location.hash = 'inbox'
  }
  const startGift = event.target.closest('[data-start-gift]')
  if (startGift && actor === 'self') {
    pendingMember = startGift.dataset.startGift
    pendingAction = 'gift'
    location.hash = confirmedCard ? 'discover/' + pendingMember + '/gift' : 'card'
  }
  const sendGift = event.target.closest('[data-send-gift]')
  if (sendGift && actor === 'self' && confirmedCard) {
    const { availability, ...gift } = confirmedCard
    updateDemo(state => { state.gifts[sendGift.dataset.sendGift] ??= gift })
    if (!demoError) location.hash = 'inbox'
  }
  const startExchange = event.target.closest('[data-start-exchange]')
  if (startExchange) {
    pendingMember = startExchange.dataset.startExchange
    pendingAction = 'exchange'
    location.hash = confirmedCard ? 'discover/' + pendingMember + '/exchange' : 'card'
  }
  const retry = event.target.closest('[data-retry-translation]')
  if (retry) {
    retriedTranslation = retry.dataset.retryTranslation
    render()
    app.querySelector('[data-retry-translation]').focus()
  }
  if (event.target.closest('[data-confirm-card]')) {
    errors = validateCard(card)
    if (!errors.length && saveCard()) {
      const { name, place, speech, topics, otherTopic, placeOther, speechOther, bio, lang, availability } = card
      const keep = (list, text) => list.includes('other') ? text || '' : ''
      const profile = { name, place, speech, topics, bio, lang, availability,
        otherTopic: keep(topics, otherTopic), placeOther: keep(place, placeOther), speechOther: keep(speech, speechOther) }
      try {
        localStorage.setItem('uw-confirmed-card', JSON.stringify(profile))
        confirmedCard = profile
      } catch { cardNotice = 'failed' }
    }
    location.hash = pendingMember && confirmedCard && cardNotice !== 'failed' ?
      'discover/' + pendingMember + '/' + pendingAction : 'card'
    pendingMember = undefined
    render()
  }
  if (event.target.closest('[data-clear]')) {
    topicFilter = ''
    regionFilter = ''
    preferences = {}
    render()
    app.querySelector('[data-filter="topic"]').focus()
  }
  if (event.target.closest('[data-open-language]') || event.target.closest('[data-close-language]')) {
    const forms = preserveFormValues()
    languageOpen = Boolean(event.target.closest('[data-open-language]'))
    render()
    restoreFormValues(forms)
    if (!languageOpen) app.querySelector('[data-open-language]')?.focus()
    return
  }
  const option = event.target.closest('[data-language]')
  if (option) {
    const forms = firstVisit ? [] : preserveFormValues()
    const choice = option.dataset.language
    if (!interfaceLanguages.includes(choice)) return
    language = choice
    if (firstVisit && !card.name && !card.bio) card.lang = choice
    firstVisit = false
    languageOpen = false
    try { localStorage.setItem('uw-language', choice) } catch {}
    savedLanguage = choice
    render()
    restoreFormValues(forms)
    app.querySelector('[data-open-language]')?.focus()
  }
})
app.addEventListener('submit', event => {
  const episodeForm = event.target.dataset.episodeForm
  if (episodeForm) {
    event.preventDefault()
    const values = new FormData(event.target)
    const value = episodeForm === 'book' ? Object.fromEntries(values) : values.get('value')
    updateDemo(state => episodeAction(state, event.target.dataset.member, actor, event.submitter?.value || episodeForm, value))
  }
  if (event.target.id === 'my-card') {
    event.preventDefault()
    captureCard(event.target)
    errors = event.submitter?.value === 'save' ? [] : validateCard(card)
    if (event.submitter?.value === 'save') saveCard()
    else if (!errors.length) location.hash = 'card/preview'
    render()
  }
  if (event.target.id === 'preferences') {
    event.preventDefault()
    preferences = Object.fromEntries(new FormData(event.target))
    render()
    app.querySelector('#results-title').focus()
  }
})
app.addEventListener('input', event => {
  if (event.target.form?.id !== 'my-card') return
  captureCard(event.target.form)
  app.querySelector('#other-topic')?.toggleAttribute('hidden', !card.topics.includes('other'))
  for (const key of ['place', 'speech']) app.querySelector(`#${key}-other`)?.toggleAttribute('hidden', !card[key].includes('other'))
  const preview = app.querySelector('#card-preview')
  if (preview) preview.innerHTML = livePreview()
  for (const [key, max] of [['name', 30], ['bio', 200]]) {
    const counter = app.querySelector(`[data-count="${key}"]`)
    if (counter) counter.textContent = [...(card[key] || '')].length + ' / ' + max
  }
})
app.addEventListener('change', event => {
  if (event.target.matches('[data-actor]')) {
    actor = event.target.value
    render()
    app.querySelector('[data-actor]').focus()
  }
  const resource = event.target.dataset.resource
  if (resource) {
    resourceFilters[resource] = event.target.value
    render()
    app.querySelector(`[data-resource="${resource}"]`).focus()
  }
  const filter = event.target.dataset.filter
  if (filter) {
    if (filter === 'topic') topicFilter = event.target.value
    if (filter === 'region') regionFilter = event.target.value
    render()
    app.querySelector(`[data-filter="${filter}"]`).focus()
  }
})
window.addEventListener('hashchange', () => {
  render()
  app.querySelector('main h1')?.setAttribute('tabindex','-1')
  app.querySelector('main h1')?.focus()
  if (location.hash === '#live') live.refresh()
})
window.addEventListener('storage', event => {
  if (event.key === 'uw-demo') {
    demoState = loadDemo(storage)
    render()
  }
})
render()

if (location.hash === '#live') live.refresh()
