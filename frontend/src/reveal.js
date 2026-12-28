// Sections slide and fade in one after another when a screen opens, instead of all appearing at once.
const visible = (el) => { if (el.nodeType !== 1) return false; const s = getComputedStyle(el); return s.position !== 'fixed' && s.display !== 'none'; };
const STEP = 140; // ms between sections: slow enough to notice, quick enough not to make anyone wait

export function reveal(root) {
  if (!root || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  let els = [...root.children].filter(visible);
  if (els.length === 1) els = [...els[0].children].filter(visible); // a page with one wrapper: stagger what is inside it
  els.slice(0, 9).forEach((el, i) => {
    if (el.classList.contains('shows')) return; // the cards in the grid come in on their own, as they load
    el.style.setProperty('--rv', `${60 + i * STEP}ms`);
    el.classList.add('rv');
    el.addEventListener('animationend', (e) => { if (e.target !== el) return; el.classList.remove('rv'); el.style.removeProperty('--rv'); });
  });
}
