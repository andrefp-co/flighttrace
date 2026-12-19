'use strict'
;(() => {
  const nav = document.querySelector('nav.suite')
  const tabs = [
    ['CAD', 'index.html#cad'],
    ['World', 'index.html#world'],
    ['Flight deck', 'deck.html'],
    ['Flight', 'index.html#flight'],
    ['Electrical', 'index.html#electrical'],
    ['PCB', 'index.html#pcb'],
    ['Bench', 'index.html#bench'],
    ['Code', 'index.html#code'],
    ['Log analysis', 'analyzer.html'],
    ['Research', 'research.html'],
  ]
  if (!nav.children.length) {
    const logo = document.createElement('a')
    logo.className = 'suiteLogo'
    logo.href = './'
    logo.innerHTML =
      '<img class="swEmblem" src="brand/emblem-small.webp?v=64" alt=""><img class="swWord" src="brand/wordmark.png?v=64" srcset="brand/wordmark-light-72h.png?v=64 3x" alt="SWORT">'
    nav.append(logo)
    for (const [label, url] of tabs) {
      const a = document.createElement('a')
      a.href = url
      a.textContent = label
      if (location.pathname.endsWith(url)) a.setAttribute('aria-current', 'page')
      nav.append(a)
    }
  } else {
    const routes = {
      drawingTab: '#drawing',
      modelTab: '#cad',
      worldOpen: '#world',
      flyTab: '#flight',
      powerTab: '#electrical',
      pcOpen: '#pcb',
      labTab: '#bench',
      codeTab: '#code',
    }
    for (const [id, hash] of Object.entries(routes)) {
      const button = document.getElementById(id)
      button.addEventListener('click', () => {
        if (location.protocol === 'file:' || location.hash === hash) return
        const method = activeStudio && !window.followingRoute ? 'pushState' : 'replaceState'
        history[method](null, '', hash)
      })
    }
    // Modal document routes are synchronized by Documents after all dialog
    // elements have been parsed, in both source and bundled builds.
  }
})()
