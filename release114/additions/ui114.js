/* FlightTrace 114. This file has no analytics or network dependency. */
(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const designer = el('designer');
  if (!designer || document.body.dataset.suite !== 'studio') return;

  // The CAD and simulation panels alternate. Keep the landmark inside its panel.
  designer.setAttribute('role', 'main');
  designer.setAttribute('aria-labelledby', 'modelTitle114');
  const heading = document.createElement('h1');
  heading.id = 'modelTitle114';
  heading.textContent = 'CAD assembly';
  designer.append(heading);
  for (const [selector, name] of [
    ['#ribbon', 'Model tools'],
    ['.cadrail.tree', 'Features and parts'],
    ['#viewport', '3D model'],
    ['.cadrail.inspector', 'Model properties']
  ]) {
    const region = designer.querySelector(selector);
    if (!region) continue;
    region.setAttribute('role', 'region');
    region.setAttribute('aria-label', name);
  }

  // Do not wait for optional scripts or depend on DOMContentLoaded for first use.
  function installHeader() {
    const bar = el('studioBar'), input = el('studioName');
    if (!bar || !input) return false;
    bar.setAttribute('role', 'banner');
    bar.setAttribute('aria-label', 'Project controls');
    const title = document.createElement('div');
    title.id = 'projectTitle114';
    title.hidden = true;
    title.setAttribute('aria-hidden', 'true');
    bar.append(title);
    function sync() {
      const name = input.value.trim();
      heading.textContent = name ? name + ' · CAD assembly' : 'CAD assembly';
      title.textContent = name;
    }
    function open() {
      sync();
      title.hidden = !title.textContent || (innerWidth > 900 && input.scrollWidth <= input.clientWidth);
    }
    input.addEventListener('focus', open);
    input.addEventListener('pointerup', open);
    input.addEventListener('input', sync);
    input.addEventListener('blur', () => { title.hidden = true; });
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape' || e.key === 'Enter') title.hidden = true;
    });
    sync();
    // A project can be restored asynchronously after the header first mounts.
    const titleTag = document.querySelector('title');
    if (titleTag) new MutationObserver(sync).observe(titleTag, {childList:true, subtree:true});
    return true;
  }
  if (!installHeader() && !globalThis.FTProject76?.simple) {
    const observer = new MutationObserver(() => {
      if (installHeader()) observer.disconnect();
    });
    observer.observe(document.body, {childList:true});
    setTimeout(() => observer.disconnect(), 30000);
  }
})();
