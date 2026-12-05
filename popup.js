// One small popup at a time (menus, Yes/No confirms, the Variables table), placed under its anchor.
// Closes on a click outside, Esc, or scrolling the page. Screen only.

let popEl = null;
function closePop() { popEl?.remove(); popEl = null; }

function showPop(anchor, ...content) {
  closePop();
  popEl = Object.assign(document.createElement('div'), { className: 'pop' });
  popEl.append(...content);
  document.body.append(popEl);
  const a = anchor.getBoundingClientRect(), w = popEl.offsetWidth, h = popEl.offsetHeight;
  const below = a.bottom + 4 + h <= innerHeight;
  popEl.style.left = `${Math.max(8, Math.min(a.left, innerWidth - w - 8))}px`;
  popEl.style.top = `${below ? a.bottom + 4 : Math.max(8, a.top - h - 4)}px`;
  popEl.querySelector('button:not([disabled]), input')?.focus({ preventScroll: true });
  return popEl;
}

const popButton = (label, onClick, { danger = false, disabled = false } = {}) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label, disabled });
  if (danger) b.className = 'danger';
  b.addEventListener('click', () => { closePop(); onClick(); });
  return b;
};

// Menu: [[label, onClick, opts], ...]
const menuPop = (anchor, items) => showPop(anchor, ...items.map(([label, fn, opts]) => popButton(label, fn, opts))).classList.add('menu');

// Yes / No question; clicking outside or Esc cancels (neither runs). message: string or nodes.
function confirmPop(anchor, message, onYes, onNo = () => {}) {
  const p = Object.assign(document.createElement('p'), { className: 'q' });
  p.append(...[message].flat());
  const row = Object.assign(document.createElement('div'), { className: 'yn' });
  row.append(popButton(tx('否', 'No'), onNo), popButton(tx('是', 'Yes'), onYes, { danger: true }));
  showPop(anchor, p, row);
}

document.addEventListener('pointerdown', e => { if (popEl && !popEl.contains(e.target)) closePop(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });
addEventListener('scroll', () => { if (popEl && !popEl.contains(document.activeElement)) closePop(); });
