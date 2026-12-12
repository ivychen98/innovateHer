const app = document.querySelector('#app')
const pages = { discover: 'Discover', card: 'My card', episodes: 'Episodes', support: 'Support' }

function render() {
  const route = location.hash.slice(1).split('/')[0] || 'discover'
  const content = route === 'discover'
    ? '<section class="hero"><h1>Find someone to talk with.</h1><p>Meet women across regions and find a partner to co-create a podcast.</p></section>'
    : '<h1>' + (pages[route] || 'Page not found') + '</h1>'
  app.innerHTML = `
    <header><div class="bar"><a class="brand" href="#discover">Unburwomen</a>
    <nav aria-label="Main navigation">${Object.entries(pages).map(([id,label]) =>
      '<a href="#' + id + '"' + (id === route ? ' aria-current="page"' : '') + '>' + label + '</a>').join('')}</nav></div></header>
    <main id="main">${content}</main><footer>Unburwomen</footer>
  `
}

window.addEventListener('hashchange', render)
render()
