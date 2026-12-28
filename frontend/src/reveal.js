// Sections slide and fade in one after another when a screen opens, instead of all appearing at once.
const visible = (el) => { if (el.nodeType !== 1) return false; const s = getComputedStyle(el); return s.position !== 'fixed' && s.display !== 'none'; };
const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const STEP = 140; // ms between sections: slow enough to notice, quick enough not to make anyone wait
const CARD_STEP = 110; // ms between cards
const GRID = '.shows, .ac-list';

function mark(el, ms) {
  el.dataset.seen = '1';
  el.style.setProperty('--rv', `${ms}ms`);
  el.classList.add('rv');
  el.addEventListener('animationend', (e) => { if (e.target !== el) return; el.classList.remove('rv'); el.style.removeProperty('--rv'); });
}

export function reveal(root) {
  if (!root || reduced()) return;
  let els = [...root.children].filter(visible);
  if (els.length === 1) els = [...els[0].children].filter(visible); // a page with one wrapper: stagger what is inside it
  const sections = els.filter((el) => !el.matches(GRID));
  sections.slice(0, 9).forEach((el, i) => mark(el, 60 + i * STEP));
  // then the cards, a little apart, starting after the last section
  const base = 60 + Math.min(sections.length, 9) * STEP;
  const cards = [...root.querySelectorAll(GRID.split(', ').map((g) => g + ' > *').join(', '))];
  cards.forEach((el, i) => { if (i < 8 && visible(el)) mark(el, base + i * CARD_STEP); else el.dataset.seen = '1'; });
}

// Cards that arrive later (the feed finishes loading) come in once, a little apart. Cards that were already shown never replay.
let watching = false;
export function watchCards() {
  if (watching || !window.MutationObserver || reduced()) return;
  watching = true;
  new MutationObserver((muts) => {
    const fresh = [];
    for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1 && !n.dataset.seen && n.parentElement?.matches(GRID)) fresh.push(n);
    fresh.forEach((el, i) => { if (i < 8) mark(el, i * CARD_STEP); else el.dataset.seen = '1'; });
  }).observe(document.body, { childList: true, subtree: true });
}
