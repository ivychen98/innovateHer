import { brandLogo } from './brand-logo.js'
import { liveDemo } from './live.js'
import { liveClient } from './live-api.js'
import { freshDemo, loadDemo, sendExchange, replyExchange, inviteEpisode, episodeAction, readyToRecord } from './demo.js'
import { blankCard, validateCard } from './card.js'
import { members, topics, regions, languages, languageNames } from './data.js'
import { dictionary } from './i18n.js'
import { resources, emergency, verifiedOn, resourceWho, resourceCosts, resourceHours, resourceNotes } from './resources.js'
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
  // Longest patterns first, so "Waiting for {} to accept." wins over "Waiting for {}".
  patterns[language] ??= Object.entries(words).filter(([key]) => key.includes('{}'))
    .sort(([a], [b]) => b.replace('{}', '').length - a.replace('{}', '').length).map(([key, value]) =>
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
  ${detail ? `<p class="note">${t('Shown in her own words. Cards are not translated.','以她自己的原话展示，卡片不做翻译。')}</p>` : `<div class="actions"><a class="button primary" href="#discover/${member.id}">${t('View card', '查看卡片')}</a></div>`}</article>
`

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
  return members.filter(member => !unlisted('demo:' + member.id) && (!topicFilter || member.topics.includes(topicFilter)) &&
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
function memberInbox() {
  if (!account.signedIn) return ''
  const status = pair => pair.booking === 'accepted' ? t('Time confirmed by both','双方已确认时间')
    : pair.started ? t('Co-creation started','已开始共创')
    : pair.invite === 'accepted' ? t('Choose an episode topic together','共同选定播客话题')
    : pair.invite === 'pending' ? t('Co-creation invitation','共创邀请')
    : pair.exchange === 'accepted' ? t('Cards exchanged','已交换卡片')
    : pair.exchange === 'pending' ? t('Card exchange','交换卡片') : t('Declined','已拒绝')
  return `<section class="panel"><span class="cap">${t('Members','成员')}</span><h2>${t('On-site inbox','站内收件箱')}</h2>
    ${myPairs === null ? `<p class="note">${t('Loading…','加载中…')}</p>` : myPairs.length ? myPairs.map(pair => `<a class="item inbox-link" href="#member/${pair.partner}">
      <span class="orb sm" aria-hidden="true"></span><div class="grow"><strong>${esc(pair.nickname || t('Member','成员'))}</strong><small>${status(pair)}</small></div>
      ${pair.waiting_on_me ? `<span class="tag needs">${t('Needs your reply','等你回应')}</span>` : ''}</a>`).join('')
      : `<p class="note">${t('No requests yet. Find someone in Discover and send a card exchange request.','还没有请求。去发现页找一位伙伴，发起交换卡片吧。')}</p>`}</section>`
}
function inbox() {
  const items = members.filter(member => !safety.blocked.includes('demo:' + member.id) && demoState.exchanges[member.id] && (actor === 'self' || actor === member.id))
  const gifts = giftInbox()
  return `${memberInbox()}<h1>${t('Demo inbox','演示收件箱')}</h1>${items.length || gifts ?
    items.map(member => inboxItem(member)).join('') + gifts : `<p>${t('No invitations yet.','暂无邀请。')}</p>`}`
}
function giftInbox() {
  return members.filter(member => !safety.blocked.includes('demo:' + member.id) && demoState.gifts[member.id] && (actor === 'self' || actor === member.id)).map(member =>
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
// UW-21/23/24: real accounts, cards saved to the account, and members who chose to be shown in Discover.
const account = liveClient()
let accountCard = null
let accountLoading = false
let accountNotice = ''
let accountMode = 'signin'
let accountError = ''
let accountBusy = false
let accountEmail = ''
const pairFlows = {}
let myPairs = null
let pairsLoading = false
let realMembers = null
let membersLoadedAt = 0
let membersLoading = false
const countryRegion = { au: 'oceania', nz: 'oceania', us: 'americas', ca: 'americas', mx: 'americas', br: 'americas',
  cn: 'asia', in: 'asia', jp: 'asia', kr: 'asia', id: 'asia', sg: 'asia', th: 'asia', vn: 'asia',
  za: 'africa', ke: 'africa', ng: 'africa', gb: 'europe', fr: 'europe', de: 'europe', es: 'europe' }
async function loadAccountCard() {
  if (!account.signedIn || accountLoading) return
  accountLoading = true
  try {
    const mine = await account.myCard()
    if (mine) card = { ...card, ...mine.card }
    card.email = account.email
    accountCard = { published: mine?.published || false, shown: mine?.shown || false, saved: Boolean(mine) }
  } catch { accountCard = { failed: true } }
  accountLoading = false
  render()
}
async function loadPairs() {
  if (pairsLoading || !account.signedIn) return
  pairsLoading = true
  try { myPairs = await account.myPairs() } catch { myPairs = myPairs || [] }
  pairsLoading = false
  render()
}
function pairFlow(id, name) {
  if (!pairFlows[id]) {
    pairFlows[id] = liveDemo(app, { t, escape: esc, render, api: account, pair: { id, name } })
    queueMicrotask(() => pairFlows[id]?.refresh())
  }
  return pairFlows[id]
}
async function loadMembers() {
  if (membersLoading) return
  membersLoading = true
  try { realMembers = await account.discover() } catch { realMembers = realMembers || [] }
  membersLoadedAt = Date.now()
  membersLoading = false
  render()
}
// UW-34: hide (this device only), block (mutual, silent) and report. Demo members are handled on this device.
let safety = (() => { try { return JSON.parse(storage.getItem('uw-safety')) || {} } catch { return {} } })()
safety = { hidden: safety.hidden || [], blocked: safety.blocked || [], names: safety.names || {} }
const saveSafety = () => { try { storage.setItem('uw-safety', JSON.stringify(safety)) } catch {} }
let myBlocks = null
let blocksLoading = false
let safetyPanel = null
let safetyNotice = null
let safetyError = ''
const blockedMember = id => (myBlocks || []).some(item => item.id === id)
const unlisted = key => safety.hidden.includes(key) || safety.blocked.includes(key) || (key.startsWith('member:') && blockedMember(key.slice(7)))
async function loadBlocks() {
  if (!account.signedIn || blocksLoading) return
  blocksLoading = true
  try { myBlocks = await account.myBlocks() } catch { myBlocks = myBlocks || [] }
  blocksLoading = false
  render()
}
const fill = (text, name) => text.replace('{}', esc(name))
function safetyMenu(key, name) {
  const real = key.startsWith('member:')
  const needsAccount = real && !account.signedIn
  const action = (kind, label) => needsAccount ? `<a class="button" href="#account/member/${key.slice(7)}" data-account-mode-link="signin">${label}</a>`
    : `<button data-safety="${kind}" data-key="${key}" data-name="${esc(name)}">${label}</button>`
  return `<details class="safety-menu"><summary aria-label="${fill(t('More options for {}','{} 的更多选项'), name)}">•••</summary><div class="menu">
    <button data-safety="hide" data-key="${key}" data-name="${esc(name)}">${t('Hide from my list','从我的列表中隐藏')}</button>
    ${action('block', fill(t('Block {}','屏蔽 {}'), name))}${action('report', t('Report…','举报…'))}
    ${needsAccount ? `<small>${t('Sign in to block or report a member.','登录后才能屏蔽或举报成员。')}</small>` : ''}</div></details>`
}
const reasons = {
  uncomfortable: ['Made me uncomfortable','让我感到不适'], fake: ['Fake or misleading card','虚假或误导的卡片'],
  private: ['Asked for private details','索要私人信息'], other: ['Something else','其他原因'],
}
function safetyView(key) {
  const panel = safetyPanel?.key === key ? safetyPanel : null
  const notice = safetyNotice?.key === key ? safetyNotice : null
  const demoNote = key.startsWith('demo:') ? `<p class="note">${t('Demo member: this is saved on this device only.','演示成员：仅保存在此设备上。')}</p>` : ''
  if (panel?.step === 'block') return `<section class="panel safety-panel" role="region" aria-labelledby="safety-title">
    <h2 id="safety-title" tabindex="-1">${fill(t('Block {}?','屏蔽 {}？'), panel.name)}</h2>
    <p>${t('You won’t see each other in Discover or the inbox, and neither of you can send requests. She isn’t told.','你们将不会在发现页或收件箱里看到彼此，也无法互相发送请求。对方不会收到通知。')}</p>${demoNote}
    ${safetyError ? `<p role="alert" class="error">${t('Couldn’t finish that. Try again.','操作没有完成，请重试。')}</p>` : ''}
    <div class="actions"><button class="primary" data-safety-confirm="block" ${accountBusy ? 'disabled' : ''}>${t('Block','屏蔽')}</button><button data-safety-cancel>${t('Cancel','取消')}</button></div></section>`
  if (panel?.step === 'report') return `<section class="panel safety-panel" role="region" aria-labelledby="safety-title">
    <h2 id="safety-title" tabindex="-1">${fill(t('Report {}','举报 {}'), panel.name)}</h2>
    ${safetyError ? `<p role="alert" class="error">${safetyError === 'reason' ? t('Choose a reason.','请选择一个原因。') : t('Couldn’t finish that. Try again.','操作没有完成，请重试。')}</p>` : ''}
    <form id="report-form" novalidate><fieldset><legend>${t('What happened?','发生了什么？')}</legend>
    ${Object.entries(reasons).map(([id, label]) => `<label class="check"><input type="radio" name="reason" value="${id}"> ${t(...label)}</label>`).join('')}</fieldset>
    <label>${t('Anything else we should know? (optional)','还有什么想补充的吗？（选填）')}<textarea name="details" maxlength="500" rows="3"></textarea></label>
    <label class="check"><input type="checkbox" name="block" checked> ${fill(t('Also block {}','同时屏蔽 {}'), panel.name)}</label>
    <p class="note">${fill(t('{} won’t know who reported her.','{} 不会知道是谁举报了她。'), panel.name)}</p>${demoNote}
    <div class="actions"><button class="primary" ${accountBusy ? 'disabled' : ''}>${t('Send report','提交举报')}</button><button type="button" data-safety-cancel>${t('Cancel','取消')}</button></div></form></section>`
  if (notice?.kind === 'reported') return `<p role="status" class="panel note">${t('Thanks for telling us. Your report was saved for review.','谢谢你告诉我们，举报已保存待审核。')}</p>`
  return ''
}
function safetyBanner() {
  if (!safetyNotice || !['hidden', 'blocked'].includes(safetyNotice.kind)) return ''
  return `<p role="status" class="panel note safety-notice">${safetyNotice.kind === 'hidden' ? fill(t('{} is hidden from your list.','已从你的列表中隐藏 {}。'), safetyNotice.name)
    : fill(t('{} is blocked.','已屏蔽 {}。'), safetyNotice.name) + (safetyNotice.reported ? ' ' + t('Your report was saved for review.','举报已保存待审核。') : '')}
    <button data-safety-undo="${safetyNotice.key}">${t('Undo','撤销')}</button></p>`
}
function safetyList() {
  const local = [...safety.hidden.map(key => [key, 'hidden']), ...safety.blocked.map(key => [key, 'blocked'])]
  const remote = (myBlocks || []).map(item => ['member:' + item.id, 'blocked', item.name])
  const all = [...local, ...remote]
  if (!all.length) return ''
  const nameOf = (key, name) => name || safety.names[key] || members.find(member => 'demo:' + member.id === key)?.name || t('Member','成员')
  return `<details class="panel safety-list"><summary>${fill(t('Hidden or blocked ({})','已隐藏或屏蔽（{}）'), String(all.length))}</summary>
    ${all.map(([key, kind, name]) => `<div class="item"><div class="grow"><strong>${esc(nameOf(key, name))}</strong>
    <small>${kind === 'hidden' ? t('Hidden from your list','已从列表中隐藏') : t('Blocked','已屏蔽')}</small></div>
    <button data-safety-undo="${key}" data-kind="${kind}">${kind === 'hidden' ? t('Show again','重新显示') : t('Unblock','取消屏蔽')}</button></div>`).join('')}</details>`
}
async function safetyUndo(key, kind) {
  if (kind === 'blocked' && key.startsWith('member:') && blockedMember(key.slice(7))) {
    let failed = false
    await accountJob(async () => {
      try { await account.block(key.slice(7), false); myBlocks = myBlocks.filter(item => 'member:' + item.id !== key); realMembers = null; membersLoadedAt = 0 }
      catch { failed = true }
    })
    if (failed) { safetyError = 'other'; render(); return }
  }
  if (kind === 'hidden') safety.hidden = safety.hidden.filter(item => item !== key)
  else safety.blocked = safety.blocked.filter(item => item !== key)
  saveSafety()
  safetyNotice = null
  render()
}
const memberMatches = () => (realMembers || []).filter(member => !unlisted('member:' + member.id) &&
  (!topicFilter || member.topics.includes(topicFilter)) &&
  (!regionFilter || regionFilter === 'unsure' || member.place.some(id => countryRegion[id] === regionFilter)) &&
  (!preferences.speech || member.speech.includes(preferences.speech)))
const realCard = (member, detail = false) => `
  <article class="partner"><div class="avatar" aria-hidden="true"></div>
  <span class="badge">${member.mine ? t('Your card','你的卡片') : t('Member','成员')}</span>
  <h${detail ? 1 : 3}>${esc(member.name)}</h${detail ? 1 : 3}>
  <p>${esc(placeText(member.place, member.placeOther))}</p><small>${esc(speechText(member.speech, member.speechOther))}</small>
  ${tags(member.topics, member.otherTopic)}
  ${member.availability ? `<p><small>${t('Availability','可用时间')} · ${esc(member.availability)}</small></p>` : ''}
  ${member.bio ? `<blockquote><small>${t('Original', '原文')} · ${languages[member.lang] || esc(member.lang)}</small>
  <span lang="${esc(member.lang)}">${esc(member.bio)}</span></blockquote>` : ''}
  ${detail ? '' : `<div class="actions"><a class="button primary" href="#member/${member.id}">${t('View card', '查看卡片')}</a></div>`}</article>`
function blockedView(key, name) {
  return `<p><a href="#discover">${t('Back to Discover', '返回发现')}</a></p><h1>${fill(t('You blocked {}','你已屏蔽 {}'), name || t('this member','这位成员'))}</h1>
    <p>${t('You won’t see each other until you unblock her.','取消屏蔽前，你们不会看到彼此。')}</p>
    <button data-safety-undo="${key}" data-kind="blocked" ${accountBusy ? 'disabled' : ''}>${t('Unblock','取消屏蔽')}</button>`
}
function memberPage(id) {
  if (blockedMember(id)) return blockedView('member:' + id, myBlocks.find(item => item.id === id)?.name)
  const listed = (realMembers || []).find(candidate => candidate.id === id)
  const flow = account.signedIn && !listed?.mine ? pairFlow(id, listed?.name || '') : null
  if (flow?.state?.gone) return `<p><a href="#discover">${t('Back to Discover', '返回发现')}</a></p>
    <h1>${t('This card isn’t available','这张卡片目前不可见')}</h1><p>${t('The member may have hidden or changed her card.','对方可能隐藏或修改了卡片。')}</p>`
  const fromPair = flow?.state?.partner
  // A member who sent you a request is visible to you even when she isn't shown in Discover.
  const member = fromPair ? { id, mine: false, ...account.toCard(fromPair) } : listed
  if (flow && !flow.state && !member) return `<p><a href="#discover">${t('Back to Discover', '返回发现')}</a></p><h1>${t('Loading…','加载中…')}</h1>`
  if (!member) return `<p><a href="#discover">${t('Back to Discover', '返回发现')}</a></p>
    <h1>${realMembers ? t('This card isn’t available','这张卡片目前不可见') : t('Loading…','加载中…')}</h1>
    ${realMembers ? `<p>${t('The member may have hidden or changed her card.','对方可能隐藏或修改了卡片。')}</p>` : ''}`
  const menu = member.mine ? '' : `<div class="card-head">${safetyMenu('member:' + id, member.name)}</div>${safetyView('member:' + id)}`
  if (flow) return `<p><a href="#discover">${t('Back to Discover', '返回发现')}</a></p>${menu}${realCard(member, true)}${flow.view()}`
  return `<p><a href="#discover">${t('Back to Discover', '返回发现')}</a></p>${menu}${realCard(member, true)}
    <section class="panel">${member.mine ? `<p>${t('This is how members see your card.','其他成员看到的就是这张卡片。')}</p>
      <a class="button" href="#card">${t('Edit my card','编辑我的卡片')}</a>`
      : `<h2>${t('Exchange cards','交换卡片')}</h2><p>${t('Sign in or create an account to exchange cards and co-create an episode.','登录或创建账户后，就可以交换卡片并一起共创播客。')}</p>
      <div class="actions"><a class="button primary" href="#account/member/${member.id}" data-account-mode-link="signup">${t('Create account','创建账户')}</a>
      <a class="button" href="#account/member/${member.id}" data-account-mode-link="signin">${t('Sign in','登录')}</a></div>`}</section>`
}
function accountPage(next) {
  if (account.signedIn) return `<div class="hero"><h1>${t('Your account','你的账户')}</h1></div>
    <section class="panel"><div class="who"><span class="orb pink md" aria-hidden="true"></span><div><strong>${esc(account.email)}</strong>
    <small>${t('Your email is used only to sign in. It is never shown to other members.','邮箱只用于登录，不会展示给其他成员。')}</small></div></div>
    <div class="actions"><a class="button primary" href="#card">${t('My card','我的卡片')}</a><button data-account-signout>${t('Sign out','退出登录')}</button></div></section>`
  const signup = accountMode === 'signup'
  const errorText = {
    login: ['Could not sign in. Check your email and password.','登录失败，请检查邮箱和密码。'],
    exists: ['An account with this email already exists. Sign in instead.','这个邮箱已注册，请直接登录。'],
    weak: ['Use a password with at least 8 characters.','密码至少需要 8 个字符。'],
    email: ['Enter a valid email address.','请输入有效邮箱。'],
    confirm: ['Check your inbox and confirm your email, then sign in.','请查收邮件并确认邮箱，然后再登录。'],
    network: ['Could not reach the server. Check your connection and try again.','连不上服务器。请检查网络后重试。'],
    other: ['Something went wrong. Try again.','操作没有完成，请重试。'],
  }
  return `<div class="hero"><h1>${signup ? t('Create your account','创建账户') : t('Sign in','登录')}</h1>
    <p>${t('An account keeps your card on any device and lets you choose to appear in Discover.','有了账户，你的卡片可以在任何设备上继续编辑，也可以选择展示在发现页。')}</p></div>
    <section class="panel account-panel"><div class="seg">
    <button type="button" class="chip" data-account-mode="signin" aria-pressed="${!signup}">${t('Sign in','登录')}</button>
    <button type="button" class="chip" data-account-mode="signup" aria-pressed="${signup}">${t('Create account','创建账户')}</button></div>
    ${accountError ? `<p role="alert" class="error">${t(...errorText[accountError])}</p>` : ''}
    <form id="account-form" novalidate data-next="${esc(next || 'card')}">
    <label>${t('Email','邮箱')}<input name="email" type="email" required autocomplete="email" value="${esc(accountEmail)}"></label>
    <label>${t('Password','密码')}<input name="password" type="password" required minlength="${signup ? 8 : 1}" autocomplete="${signup ? 'new-password' : 'current-password'}">
    ${signup ? `<small>${t('At least 8 characters.','至少 8 个字符。')}</small>` : ''}</label>
    <button class="primary" ${accountBusy ? 'disabled' : ''}>${signup ? t('Create account','创建账户') : t('Sign in','登录')}</button></form>
    <p class="note">${t('Your email is used only to sign in. It is never shown to other members.','邮箱只用于登录，不会展示给其他成员。')}</p></section>`
}
function accountBar() {
  if (!account.signedIn) return `<section class="panel account-bar"><div><strong>${t('Save your card to an account','把卡片保存到账户')}</strong>
    <small>${t('Without an account, your draft stays on this device as a demo.','没有账户时，草稿只作为演示保存在此设备上。')}</small></div>
    <div class="actions"><a class="button primary" href="#account/card" data-account-mode-link="signup">${t('Create account','创建账户')}</a>
    <a class="button" href="#account/card" data-account-mode-link="signin">${t('Sign in','登录')}</a></div></section>`
  if (!accountCard) return `<section class="panel account-bar"><p role="status">${t('Loading your card…','正在加载你的卡片…')}</p></section>`
  const notices = {
    saved: ['Draft saved to your account.','草稿已保存到你的账户。'],
    confirmed: ['Card confirmed. Others see this version once you show it in Discover.','卡片已确认。展示在发现页后，其他成员会看到这个版本。'],
    shown: ['Your card is now shown in Discover.','你的卡片已展示在发现页。'],
    hidden: ['Your card is hidden from Discover.','你的卡片已从发现页隐藏。'],
    error: ['Couldn’t save to your account. Your entries are still here. Try again.','保存到账户失败，输入仍保留。请重试。'],
  }
  const status = accountCard.shown ? t('Shown in Discover','已展示在发现页') : accountCard.published ? t('Confirmed · not shown in Discover','已确认 · 未展示在发现页')
    : accountCard.saved ? t('Draft · not confirmed yet','草稿 · 尚未确认') : t('No card yet','还没有卡片')
  return `<section class="panel account-bar"><div class="who"><span class="orb pink md" aria-hidden="true"></span><div>
    <strong>${esc(account.email)}</strong><small>${status}</small></div></div>
    ${accountNotice ? `<p role="status" class="${accountNotice === 'error' ? 'error' : 'note'}">${t(...notices[accountNotice])}</p>` : ''}
    <div class="actions">${accountCard.published ? (accountCard.shown
      ? `<button data-show-card="false" ${accountBusy ? 'disabled' : ''}>${t('Hide from Discover','从发现页隐藏')}</button>`
      : `<button class="primary" data-show-card="true" ${accountBusy ? 'disabled' : ''}>${t('Show my card in Discover','在发现页展示我的卡片')}</button>`) : ''}</div>
    <small>${t('Discover shows your nickname, places, languages, topics and introduction. Gender, email and availability are never shown there. Edits appear after you confirm again.',
      '发现页显示昵称、地区、语言、话题和自我介绍；性别、邮箱和可用时间不会在那里显示。修改后需再次确认才会更新。')}</small></section>`
}

function discovery(id, step) {
  if (id) {
    const member = members.find(candidate => candidate.id === id)
    if (member && step === 'gift' && confirmedCard && actor === 'self') {
      return `<p><a href="#discover/${member.id}">${t('Back to card','返回卡片')}</a></p>
      <h1>${t('Send a demo card to','送出演示卡片给')} ${esc(member.name)}</h1>
      ${sharedCard(confirmedCard)}<button class="primary" data-send-gift="${member.id}">${t('Confirm demo gift','确认演示赠卡')}</button>`
    }
    if (member && safety.blocked.includes('demo:' + member.id)) return blockedView('demo:' + member.id, member.name)
    if (member && actor === 'self' && step === 'exchange' && confirmedCard) return confirmExchange(member)
    return `<p><a href="#discover">${t('Back to Discover', '返回发现')}</a></p>` +
      (member ? `<div class="card-head">${safetyMenu('demo:' + member.id, member.name)}</div>` + safetyView('demo:' + member.id) + memberCard(member, true) + exchangePanel(member) : `<h1>${t('Card unavailable', '卡片暂不可用')}</h1>`)
  }
  const matches = results()
  return `<section class="hero"><h1>${t('Find someone to talk with.', '找一个可以聊聊的人。')}</h1>
    <p>${t('Meet women across regions and find a partner to co-create a podcast.', '认识来自不同地区的女性，找一位可以一起制作播客的伙伴。')}</p>
    <div class="actions"><a class="button primary" href="#live">${t('Try the two-account demo','体验双账号演示')}</a>
    <small>${t('Two real test accounts go from an exchange request to starting co-creation.','两个真实测试账号从交换请求走到开始共创。')}</small></div></section>
    ${safetyBanner()}${filters()}<h2 id="results-title" tabindex="-1">${t('Recommended for you', '为你推荐')}</h2>
    <p class="muted">${t('Members who chose to show their card come first. Demo members are labelled.', '选择展示卡片的成员排在前面，演示成员会有标注。')}</p>
    <div class="grid">${matches.length || memberMatches().length ? memberMatches().map(member => realCard(member)).join('') + matches.map(member => memberCard(member)).join('') :
      `<section class="panel"><h3>${t('No partners match yet', '暂时没有符合偏好的伙伴')}</h3>
      <button data-clear>${t('Clear filters', '清除筛选')}</button></section>`}</div>${safetyList()}`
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
    <p class="note">${t('Everyone sees your card in your own words. Cards are not translated.','所有人看到的都是你的原话，卡片不做翻译。')}</p>`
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
    <p>${account.signedIn ? t('Saved to your account. Others see it only after you confirm it and choose to show it in Discover.','保存在你的账户中。只有在你确认并选择展示到发现页后，其他成员才能看到。')
      : t('Saved as a draft on this device. Nothing is sent until you choose to.','草稿保存在此设备上，在你主动选择之前不会发送任何内容。')}</p></div>${accountBar()}
    <div class="two card-layout"><section class="panel">
    <div class="section-head"><span class="cap">${t('Personal info card · Form','个人卡片 · 表单')}</span>
    ${confirmedCard ? `<span class="badge">${t('Confirmed card available','已确认的卡片可供使用')}</span>` : ''}</div>
    ${account.signedIn ? '' : `<p class="note">${t('Demo only. Use a fictional email and details.', '仅供演示。请填写虚构邮箱及资料。')}</p>`}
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
    ${account.signedIn ? `<label>${t(...labels.email)}<input name="email" type="email" value="${esc(account.email)}" readonly>
    <small>${t('Your account email. Never shown to partners.','你的账户邮箱，不会展示给伙伴。')}</small></label>` : field('email','email',required)}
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

// Member episodes with a confirmed time lead straight to their recording room.
function memberEpisodes() {
  if (!account.signedIn) return ''
  const booked = (myPairs || []).filter(pair => pair.started)
  return `<section class="panel"><span class="cap">${t('Members','成员')}</span><h2>${t('Your episodes','你的播客')}</h2>
    ${myPairs === null ? `<p class="note">${t('Loading…','加载中…')}</p>` : booked.length ? booked.map(pair => `<div class="item"><span class="orb sm" aria-hidden="true"></span>
      <div class="grow"><strong>${esc(pair.nickname || t('Member','成员'))}</strong><small>${pair.booking === 'accepted' ? t('Time confirmed by both','双方已确认时间') : t('Co-creation started','已开始共创')}</small></div>
      <a class="button${pair.booking === 'accepted' ? ' primary' : ''}" href="#member/${pair.partner}">${pair.booking === 'accepted' ? t('Go to the recording room','前往录制间') : t('Open episode','打开播客')}</a></div>`).join('')
      : `<p class="note">${t('Episodes appear here once you start co-creating with another member.','和其他成员开始共创后，播客会显示在这里。')}</p>`}</section>`
}
function episodes() {
  const entries = members.filter(member => !safety.blocked.includes('demo:' + member.id) && demoState.episodes[member.id] && (actor === 'self' || actor === member.id))
  return `${memberEpisodes()}<h1>${t('Demo episodes','演示播客')}</h1>${entries.length ?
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
const emergencyKinds = { any: ['Emergency','紧急电话'], police: ['Police','报警'], ambulance: ['Ambulance','急救'], mobile: ['From a mobile','手机拨打'] }
const contactLabels = { call: ['Call','电话'], text: ['Text','短信'], whatsapp: ['WhatsApp','WhatsApp'], ussd: ['Dial','拨打'] }
const telHref = (kind, value) => /^[+\d][\d\s-]*$/.test(value) ? ` href="${kind === 'text' ? 'sms' : 'tel'}:${value.replace(/[\s-]/g, '')}"` : ''
function resourceCard(item) {
  const verified = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(verifiedOn + 'T00:00:00Z'))
  return `<article class="partner resource" data-resource-id="${item.id}"><span class="badge">${t(...countries[item.country])}</span>
    <h3 lang="${item.langs[0] || 'en'}">${esc(item.name)}</h3>
    <div class="chips"><span class="tag">${t(...resourceTypes[item.type])}</span></div>
    <p>${t(...resourceWho[item.who])}</p>
    <ul class="contacts">${item.contacts.map(([kind, value]) => `<li>${t(...contactLabels[kind])} · <a${telHref(kind, value)}>${esc(value)}</a></li>`).join('')}</ul>
    <dl class="facts">${item.hours ? `<dt>${t('Hours','时间')}</dt><dd>${t(...resourceHours[item.hours])}</dd>` : ''}
    ${item.cost ? `<dt>${t('Cost','费用')}</dt><dd>${t(...resourceCosts[item.cost])}</dd>` : ''}
    <dt>${t('Languages','语言')}</dt><dd>${item.langs.length ? item.langs.map(id => languages[id]).join(' · ') : t('Not listed by the source','来源未列出')}</dd></dl>
    ${(item.notes || []).map(id => `<p class="note">${t(...resourceNotes[id])}</p>`).join('')}
    <p class="verified">✓ ${t('Verified {}','已核验 {}').replace('{}', verified)}</p>
    <div class="actions">${item.url ? `<a class="button" href="${item.url}" target="_blank" rel="noopener noreferrer">${t('Official site','官方网站')} ↗</a>` : ''}
    <a class="button" href="${item.source}" target="_blank" rel="noopener noreferrer">${t('Source we checked','核验来源')} ↗</a></div></article>`
}
function support() {
  const { region = '', language: lang = '', type = '' } = resourceFilters
  const list = resources.filter(item => (!region || item.country === region) && (!type || item.type === type)
    && (!lang || item.langs.includes(lang) || (item.notes || []).includes('interpreters')))
  const sos = region && emergency[region]
  return `<section class="hero"><h1>${t('Support near you','查找地区支持资源')}</h1>
    <p>${t('Choose the area, language and type of support you want to explore.','自主选择想查找的地区、语言与资源类型。')}</p></section>
    <section class="panel urgent" role="note"><strong>${t('In danger right now?','此刻有危险？')}</strong>
    ${sos ? `${t('Call','请拨打')} ${sos.map(([kind, number]) => `<span class="sos">${t(...emergencyKinds[kind])} <a href="tel:${number}">${number}</a></span>`).join(' · ')}`
      : t('Call your local emergency number. Choose a country to see it.','请拨打当地紧急电话。选择国家后可看到号码。')}</section>
    <section class="panel"><div class="grid">
    ${[['region', t('Country','国家'),countries],['language',t('Language','语言'),languages],['type',t('Type','类型'),resourceTypes]].map(([key,label,items]) =>
      `<label>${label}<select data-resource="${key}"><option value="">${t('Any','不限')}</option>
      ${options(items,resourceFilters[key])}</select></label>`).join('')}</div>
    <p class="note">${t('We only list services. We never contact them for you or share your card with them.','我们只列出服务信息，不会替你联系它们，也不会把你的卡片分享给它们。')}</p></section>
    ${list.length ? `<p class="note" role="status">${t('{} verified services','{} 个已核验服务').replace('{}', list.length)}</p><section class="grid resources">${list.map(resourceCard).join('')}</section>`
      : `<section class="panel" role="status"><h2>${t('Nothing verified here yet','此筛选范围内暂无已核验资源')}</h2>
    <p>${t('We haven’t verified a service for this combination yet. Try another language or type.','这个组合还没有已核验的服务，可以换一种语言或类型试试。')}</p></section>`}
    <p class="note">${t('Numbers and hours were checked against official pages on the date shown. Services can change, so check the official site before you rely on them.','号码和时间已于所示日期对照官方页面核验。服务可能变动，使用前请查看官方网站。')}</p>`
}

let publicEpisode = null
function publishedPage(id) {
  if (!/^[a-f0-9-]{36}$/i.test(id || '')) return `<h1>${t('Episode unavailable', '播客暂不可用')}</h1>`
  if (publicEpisode?.id !== id) {
    if (publicEpisode?.url) URL.revokeObjectURL(publicEpisode.url)
    const item = { id }
    publicEpisode = item
    account.publicAudio(id).then(blob => {
      if (publicEpisode === item && blob) item.url = URL.createObjectURL(blob)
      else item.unavailable = true
    }).catch(() => { item.unavailable = true }).finally(() => {
      if (location.hash === '#published/' + id) render()
    })
  }
  return `<section class="panel"><h1>${t('Unburwomen episode', 'Unburwomen 播客')}</h1>
    ${publicEpisode.url ? `<audio controls src="${publicEpisode.url}"></audio>` : `<p role="status">${publicEpisode.unavailable ?
      t('Episode unavailable', '播客暂不可用') : t('Loading episode…', '正在加载播客…')}</p>`}</section>`
}
let live
function render() {
  const [requestedRoute, id, step] = (location.hash.slice(1) || 'discover').split('/')
  const route = requestedRoute === 'accoun' ? 'account' : requestedRoute
  if (route === 'live') live ??= liveDemo(app, { t, escape: esc, render, api: account })
  const content = route === 'live' ? live.view() : route === 'discover'
    ? discovery(id, step)
    : route === 'episodes' ? episodes()
    : route === 'support' ? support()
    : route === 'inbox' ? inbox()
    : route === 'card' ? (id === 'preview' ? cardPreview() : cardForm())
    : route === 'account' ? accountPage([id, step].filter(Boolean).join('/'))
    : route === 'member' ? memberPage(id)
    : route === 'published' ? publishedPage(id)
    : '<h1>' + t(...(pages[route] || ['Page not found', '找不到页面'])) + '</h1>'
  document.documentElement.lang = { zh: 'zh-Hans', 'zh-Hant': 'zh-Hant' }[language] || language
  app.innerHTML = `
    <header><div class="bar"><a class="brand" href="#discover"><img src="${brandLogo}" alt="Unburwomen" width="612" height="132"></a>
    <nav aria-label="${t('Main navigation', '主导航')}">${Object.entries(pages).map(([id,label]) =>
      '<a href="#' + id + '"' + (id === route ? ' aria-current="page"' : '') + '>' + t(...label) + '</a>').join('')}</nav><div class="actions head-actions">${account.signedIn ? `<a class="button" href="#inbox"${route === 'inbox' ? ' aria-current="page"' : ''}>${t('Inbox','收件箱')}</a>` : ''}<a class="button" href="#account"${route === 'account' ? ' aria-current="page"' : ''}>${account.signedIn ? '👤 ' + esc(account.email.split('@')[0]) : t('Sign in','登录')}</a>
    <button data-open-language aria-haspopup="dialog" aria-label="${t('Change language','切换语言')}">🌐 <span lang="${language}">${languages[language]}</span></button></div></div></header>
    <main id="main">${['inbox','episodes','card'].includes(route) && !(route === 'card' && account.signedIn) ? `<aside class="panel actions" aria-label="${t('Demo controls','演示控制')}">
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
  if (['card', 'account'].includes(route) && account.signedIn && !accountCard && !accountLoading) loadAccountCard()
  if (['discover', 'member'].includes(route) && !membersLoading && Date.now() - membersLoadedAt > 20000) loadMembers()
  if (['inbox', 'episodes'].includes(route) && account.signedIn && myPairs === null && !pairsLoading) loadPairs()
  if (['discover', 'member'].includes(route) && account.signedIn && myBlocks === null && !blocksLoading) loadBlocks()
  if (firstVisit || languageOpen) {
    const dialog = app.querySelector('dialog')
    dialog.addEventListener('cancel', event => {
      event.preventDefault()
      if (!firstVisit) { languageOpen = false; render() }
    })
    dialog.showModal()
  }
}

function accountProblem(error) {
  if (!error?.status) return 'network'
  const code = String(error.code || '') + ' ' + String(error.message || '')
  if (/already|exists|registered/i.test(code)) return 'exists'
  if (/weak|password/i.test(code) && error.status !== 400) return 'weak'
  if (error.status === 422 && /password/i.test(code)) return 'weak'
  if ([400, 401].includes(error.status)) return 'login'
  return 'other'
}
async function finishSafety(panel, { block, reason, details = '' }) {
  const { key, name } = panel
  const real = key.startsWith('member:')
  let failed = false
  if (real) {
    await accountJob(async () => {
      try {
        if (reason) await account.report(key.slice(7), reason, details, block)
        else await account.block(key.slice(7), true)
        if (block) { myBlocks = [{ id: key.slice(7), name }, ...(myBlocks || []).filter(item => 'member:' + item.id !== key)]; pairFlows[key.slice(7)]?.stop(); delete pairFlows[key.slice(7)]; myPairs = null }
      } catch { failed = true }
    })
  } else if (block && !safety.blocked.includes(key)) safety.blocked.push(key)
  if (failed) { safetyError = 'other'; render(); return }
  saveSafety()
  safetyPanel = null
  safetyError = ''
  safetyNotice = block ? { kind: 'blocked', key, name, reported: Boolean(reason) } : { kind: 'reported', key, name }
  if (block) location.hash = 'discover'
  else { render(); app.querySelector('[role="status"]')?.focus() }
}
async function accountJob(job) {
  if (accountBusy) return
  accountBusy = true
  render()
  try { await job() } finally { accountBusy = false; render() }
}
app.addEventListener('click', event => {
  const safetyButton = event.target.closest('[data-safety]')
  if (safetyButton) {
    const { key, name } = safetyButton.dataset
    safety.names[key] = name
    safetyError = ''
    if (safetyButton.dataset.safety === 'hide') {
      if (!safety.hidden.includes(key)) safety.hidden.push(key)
      saveSafety()
      safetyNotice = { kind: 'hidden', key, name }
      safetyPanel = null
      location.hash = 'discover'
      return
    }
    safetyPanel = { key, name, step: safetyButton.dataset.safety }
    render()
    app.querySelector('#safety-title')?.focus()
    return
  }
  if (event.target.closest('[data-safety-cancel]')) {
    const key = safetyPanel?.key
    safetyPanel = null
    safetyError = ''
    render()
    app.querySelector(`[data-key="${key}"]`)?.closest('details')?.querySelector('summary')?.focus()
    return
  }
  if (event.target.closest('[data-safety-confirm]') && safetyPanel) {
    finishSafety(safetyPanel, { block: true })
    return
  }
  const undo = event.target.closest('[data-safety-undo]')
  if (undo) {
    const key = undo.dataset.safetyUndo
    safetyUndo(key, undo.dataset.kind || safetyNotice?.kind || 'blocked')
    return
  }
  const back = event.target.closest('[data-return-to]')
  if (back) try { sessionStorage.setItem('uw-return', back.dataset.returnTo) } catch {}
  const mode = event.target.closest('[data-account-mode]') || event.target.closest('[data-account-mode-link]')
  if (mode) {
    accountMode = mode.dataset.accountMode || mode.dataset.accountModeLink
    accountError = ''
    if (mode.dataset.accountMode) { render(); app.querySelector(`[data-account-mode="${accountMode}"]`)?.focus(); return }
  }
  if (event.target.closest('[data-account-signout]')) {
    accountJob(async () => {
      await account.signOut()
      accountCard = null
      accountNotice = ''
      for (const id of Object.keys(pairFlows)) { pairFlows[id].stop(); delete pairFlows[id] }
      myPairs = null
      myBlocks = null
      card = blankCard(language)
      confirmedCard = undefined
      try { localStorage.removeItem('uw-card'); localStorage.removeItem('uw-confirmed-card') } catch {}
      membersLoadedAt = 0
    })
    return
  }
  const show = event.target.closest('[data-show-card]')
  if (show) {
    const shown = show.dataset.showCard === 'true'
    accountJob(async () => {
      try {
        await account.showCard(shown)
        accountCard = { ...accountCard, shown }
        accountNotice = shown ? 'shown' : 'hidden'
        membersLoadedAt = 0
      } catch { accountNotice = 'error' }
    })
    return
  }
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
    if (!errors.length && account.signedIn) accountJob(async () => {
      try {
        await account.confirmCard(card)
        accountCard = { ...accountCard, saved: true, published: true }
        accountNotice = 'confirmed'
        let back = null
        try { back = sessionStorage.getItem('uw-return'); sessionStorage.removeItem('uw-return') } catch {}
        if (back) { const id = back.split('/')[1]; pairFlows[id]?.stop(); delete pairFlows[id]; location.hash = back }
      } catch { accountNotice = 'error' }
    })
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
  if (event.target.id === 'report-form' && safetyPanel) {
    event.preventDefault()
    const values = new FormData(event.target)
    const reason = values.get('reason')
    if (!reasons[reason]) { safetyError = 'reason'; render(); app.querySelector('[role="alert"]')?.focus(); return }
    finishSafety(safetyPanel, { reason, details: String(values.get('details') || '').slice(0, 500), block: values.get('block') === 'on' })
    return
  }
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
    if (event.submitter?.value === 'save') {
      saveCard()
      if (account.signedIn) accountJob(async () => {
        try {
          await account.saveCard(card)
          accountCard = { ...accountCard, saved: true }
          accountNotice = 'saved'
        } catch { accountNotice = 'error' }
      })
    } else if (!errors.length) location.hash = 'card/preview'
    render()
  }
  if (event.target.id === 'account-form') {
    event.preventDefault()
    const data = new FormData(event.target)
    const next = event.target.dataset.next || 'card'
    const email = String(data.get('email')).trim()
    accountEmail = email
    const password = String(data.get('password'))
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { accountError = 'email'; render(); return }
    if (accountMode === 'signup' && password.length < 8) { accountError = 'weak'; render(); return }
    accountJob(async () => {
      accountError = ''
      try {
        if (accountMode === 'signup') {
          if (!(await account.signUp(email, password))) { accountError = 'confirm'; accountMode = 'signin'; return }
        } else await account.signIn(email, password)
        accountCard = null
        accountNotice = ''
        membersLoadedAt = 0
        location.hash = next
      } catch (error) { accountError = accountProblem(error) }
    })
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
  const memberRoute = location.hash.match(/^#member\/(.+)$/)
  if (memberRoute && account.signedIn && pairFlows[memberRoute[1]]) pairFlows[memberRoute[1]].refresh()
  if (['#inbox', '#episodes'].includes(location.hash) && account.signedIn) { myPairs = myPairs ?? null; loadPairs() }
})
window.addEventListener('storage', event => {
  if (event.key === 'uw-demo') {
    demoState = loadDemo(storage)
    render()
  }
})
render()

if (location.hash === '#live') live.refresh()
