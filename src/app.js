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

function render() {
  const route = location.hash.slice(1).split('/')[0] || 'discover'
  const content = route === 'discover'
    ? `<section class="hero"><h1>${t('Find someone to talk with.', '找一个可以聊聊的人。')}</h1>
      <p>${t('Meet women across regions and find a partner to co-create a podcast.', '认识来自不同地区的女性，找一位可以一起制作播客的伙伴。')}</p></section>`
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
  const option = event.target.closest('[data-language]')
  if (option) {
    language = option.dataset.language
    firstVisit = false
    try { localStorage.setItem('uw-language', language) } catch {}
    render()
  }
})
window.addEventListener('hashchange', render)
render()
