'use strict'
;(() => {
  const nav = document.querySelector('nav.suite')
  const tabs = [
    ['CAD', './#cad'],
    ['Flight', './#flight'],
    ['Electrical', './#electrical'],
    ['Bench', './#bench'],
    ['Code', './#code'],
    ['Log analysis', 'analyzer.html'],
    ['Research', 'research.html'],
  ]
  if (!nav.children.length) {
    const logo = document.createElement('a')
    logo.className = 'suiteLogo'
    logo.href = './'
    logo.textContent = 'SWORT'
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
        if (location.protocol !== 'file:') history.replaceState(null, '', tabs[i][1].slice(2))
      })
    }
  }
})()
