'use strict'
;(() => {
  const nav = document.querySelector('nav.suite')
  const tabs = [
    ['CAD', './#cad'],
    ['World', './#world'],
    ['Flight deck', 'deck.html'],
    ['Flight', './#flight'],
    ['Electrical', './#electrical'],
    ['PCB', './#pcb'],
    ['Bench', './#bench'],
    ['Code', './#code'],
    ['Log analysis', 'analyzer.html'],
    ['Research', 'research.html'],
  ]
  if (!nav.children.length) {
    const logo = document.createElement('a')
    logo.className = 'suiteLogo'
    logo.href = './'
    logo.innerHTML =
      '<img class="swEmblem" src="brand/emblem.webp?v=34" alt=""><img class="swWord" src="brand/wordmark.png?v=34" srcset="brand/wordmark-light-72h.png?v=34 3x" alt="SWORT">'
    nav.append(logo)
    for (const [label, url] of tabs) {
      const a = document.createElement('a')
      a.href = url
      a.textContent = label
      if (location.pathname.endsWith(url)) a.setAttribute('aria-current', 'page')
      nav.append(a)
    }
  } else {
    for (const [i, button] of [...nav.querySelectorAll('button')].entries()) {
      button.addEventListener('click', () => {
        if (location.protocol !== 'file:')
          history.replaceState(
            null,
            '',
            tabs.filter(([, url]) => url.startsWith('./#'))[i][1].slice(2)
          )
      })
    }
  }
})()
