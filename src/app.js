import { members, topics, regions, languages } from './data.js'
const app = document.querySelector('#app')
const pages = {
  discover: ['Discover', '发现'],
  card: ['My card', '我的卡片'],
  episodes: ['Episodes', '播客'],
  support: ['Support', '支持'],
}
let savedLanguage
try { savedLanguage = localStorage.getItem('uw-language') } catch {}
let language = savedLanguage === 'zh' ? 'zh' : 'en'
let firstVisit = !['en', 'zh'].includes(savedLanguage)
const t = (en, zh) => language === 'zh' ? zh : en

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]))
const demo = () => t('Demo member', '演示成员')
const tags = ids => '<div class="chips">' + ids.map(id =>
  '<span class="tag">' + t(...topics[id]) + '</span>').join('') + '</div>'
const memberCard = (member, detail = false) => `
  <article class="partner"><div class="avatar" aria-hidden="true">${member.name[0]}</div>
  <span class="badge">${demo()}</span><h${detail ? 1 : 3}>${esc(member.name)}</h${detail ? 1 : 3}>
  <p>${t(...member.place)}</p><small>${t('Speaks', '口语')} · ${member.speech.map(id => languages[id]).join(' · ')}</small>
  ${tags(member.topics)}
  <blockquote><small>${t('Original', '原文')} · ${languages[member.lang]}</small>
  <span lang="${member.lang}">${esc(member.bio)}</span></blockquote>
  ${detail ? '' : `<div class="actions"><a class="button" href="#discover/${member.id}">${t('View card', '查看卡片')}</a></div>`}</article>
`

let topicFilter = ''
let regionFilter = ''
let preferences = {}
const times = { evenings: ['Weekday evenings','工作日晚上'], weekends: ['Weekends','周末'] }
const experiences = { similar: ['Similar','相似'], different: ['Different','不同'] }
const options = (dictionary, selected) => Object.entries(dictionary).map(([id, label]) =>
  `<option value="${id}"${id === selected ? ' selected' : ''}>${Array.isArray(label) ? t(...label) : label}</option>`).join('')
function filters() {
  return `<section class="panel"><h2>${t('Find partners your way', '按你的偏好找伙伴')}</h2>
    <label>${t('Topics I’d like to talk about', '想聊的话题')}
    <select data-filter="topic"><option value="">${t('Any topic', '不限话题')}</option>
    ${options(topics, topicFilter)}</select></label>
    <label>${t('Regions I’d like to meet', '想认识的地区')}
    <select data-filter="region"><option value="">${t('Any region', '不限地区')}</option>
    <option value="unsure"${regionFilter === 'unsure' ? ' selected' : ''}>${t('Not sure yet', '还没想好')}</option>
    ${options(regions, regionFilter)}</select></label>
    <details><summary>${t('More partner preferences', '更多伙伴偏好')}</summary>
    <form id="preferences"><div class="grid">
    ${[['speech',t('Chat language','对话语言'),languages], ['time',t('When I’m free','可用时间'),times], ['experience',t('Experiences','经历'),experiences]].map(([key,label,values]) =>
      `<label>${label}<select name="${key}"><option value="">${t('No preference','无偏好')}</option>${options(values,preferences[key])}</select></label>`).join('')}
    </div><button class="primary">${t('Update recommendations','更新推荐')}</button></form></details>
    <div class="actions"><button data-clear>${t('Clear all','清除全部')}</button></div></section>`
}
function results() {
  return members.filter(member => (!topicFilter || member.topics.includes(topicFilter)) &&
    (!regionFilter || regionFilter === 'unsure' || member.region === regionFilter) &&
    (!preferences.speech || member.speech.includes(preferences.speech)) &&
    (!preferences.time || member.time === preferences.time) &&
    (!preferences.experience || member.experience === preferences.experience))
}
function discovery(id) {
  if (id) {
    const member = members.find(candidate => candidate.id === id)
    return `<p><a href="#discover">${t('Back to Discover', '返回发现')}</a></p>` +
      (member ? memberCard(member, true) : `<h1>${t('Card unavailable', '卡片暂不可用')}</h1>`)
  }
  const matches = results()
  return `<section class="hero"><h1>${t('Find someone to talk with.', '找一个可以聊聊的人。')}</h1>
    <p>${t('Meet women across regions and find a partner to co-create a podcast.', '认识来自不同地区的女性，找一位可以一起制作播客的伙伴。')}</p></section>
    ${filters()}<h2 id="results-title" tabindex="-1">${t('Recommended for you', '为你推荐')}</h2>
    <p class="muted">${t('Browse demo cards before creating your own.', '可以先浏览演示成员，再填写自己的卡片。')}</p>
    <div class="grid">${matches.length ? matches.map(member => memberCard(member)).join('') :
      `<section class="panel"><h3>${t('No partners match yet', '暂时没有符合偏好的伙伴')}</h3>
      <button data-clear>${t('Clear filters', '清除筛选')}</button></section>`}</div>`
}

function render() {
  const [route = 'discover', id] = (location.hash.slice(1) || 'discover').split('/')
  const content = route === 'discover'
    ? discovery(id)
    : '<h1>' + t(...(pages[route] || ['Page not found', '找不到页面'])) + '</h1>'
  document.documentElement.lang = language === 'zh' ? 'zh-Hans' : 'en'
  app.innerHTML = `
    <header><div class="bar"><a class="brand" href="#discover">Unburwomen</a>
    <nav aria-label="${t('Main navigation', '主导航')}">${Object.entries(pages).map(([id,label]) =>
      '<a href="#' + id + '"' + (id === route ? ' aria-current="page"' : '') + '>' + t(...label) + '</a>').join('')}</nav><button data-language="${t('zh', 'en')}" lang="${t('zh-Hans', 'en')}">${t('简体中文', 'English')}</button></div></header>
    <main id="main">${content}</main><footer>Unburwomen</footer>
    <dialog aria-labelledby="language-title"><h2 id="language-title">Choose your language · 选择界面语言</h2>
    <div class="actions"><button data-language="en" lang="en">English</button>
    <button data-language="zh" lang="zh-Hans">简体中文</button></div></dialog>
  `
  if (firstVisit) {
    const dialog = app.querySelector('dialog')
    dialog.addEventListener('cancel', event => event.preventDefault())
    dialog.showModal()
  }
}

app.addEventListener('click', event => {
  if (event.target.closest('[data-clear]')) {
    topicFilter = ''
    regionFilter = ''
    preferences = {}
    render()
    app.querySelector('[data-filter="topic"]').focus()
  }
  const option = event.target.closest('[data-language]')
  if (option) {
    language = option.dataset.language
    firstVisit = false
    try { localStorage.setItem('uw-language', language) } catch {}
    render()
  }
})
app.addEventListener('submit', event => {
  if (event.target.id === 'preferences') {
    event.preventDefault()
    preferences = Object.fromEntries(new FormData(event.target))
    render()
    app.querySelector('#results-title').focus()
  }
})
app.addEventListener('change', event => {
  const filter = event.target.dataset.filter
  if (filter) {
    if (filter === 'topic') topicFilter = event.target.value
    if (filter === 'region') regionFilter = event.target.value
    render()
    app.querySelector(`[data-filter="${filter}"]`).focus()
  }
})
window.addEventListener('hashchange', render)
render()
