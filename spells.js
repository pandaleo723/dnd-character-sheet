// Spells: one ordered list per view (list rows / cards), drawn by this file onto pages 2, 3 and extra spell pages.
// A spell is { id?, f, m?, snap? }:
// - id: spell data id when linked; linked fields follow the data in the current language.
// - f: typed text per field (level, name, time, range, comp, remark, details); for a linked spell only the
//   fields that differ from the data. Emptying a linked field brings the data text back (type a space to blank it).
// - src: where the spell comes from ("种族特性", "起源特性", an item...), shown before the remark as "src || remark"
//   like the Chinese template; typing "x || ..." in the remark sets it.
// - brk: starts on a new page (blank rows fill the rest of the page before it, so it stays put when spells are added above).
// - m: marker ticked: true, or a colour "#rrggbb" picked by holding the dot (DOT_COLORS). snap: the data text, kept for spells outside SRD 5.2 so other devices without data.js can show them.
// null = a blank row. "Unlink" keeps the text and stops following the data.
// Rows flow page to page like text: a row that no longer fits moves to the next page, pages are added as needed.
// extraPages = empty pages the user added after those.
// Uses app.js (DATA, prefs, t, tx, named, toNum, byName, autoGrow, currentClass, noData), vars.js (setRaw),
// popup.js (menuPop, confirmPop) and sheet-lang.js (SHEET_ZH).

const SPELL_KEYS = ['level', 'name', 'time', 'range', 'comp', 'remark', 'details'];
const SPELL_ARIA = { level: 'level', name: 'name', time: 'casting time', range: 'range', comp: 'components', remark: 'remark', details: 'details', desc: 'description' };
const spellState = { layout: 'classic', view: 'list', extraPages: 0, list: [], cards: [] };
const SPELL_BY_ID = new Map(DATA.spells.map(s => [s.id, s]));
const L = en => (prefs.lang === 'zh' ? SHEET_ZH[en] || en : en);
const spellKind = () => (spellState.layout === 'alt' ? spellState.view : 'list');
const spellArr = () => spellState[spellKind()];
const trimArr = a => { while (a.length && !a.at(-1)) a.pop(); return a; };
const mk = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

// ---------- text from the spell data ----------
const shortDuration = s => (prefs.lang === 'zh'
  ? s.duration.zh.replace(/^至多\s*/, '').replace(/(\d)\s+/, '$1')
  : s.duration.en.replace(/^Up to /, '').replace(/ minutes?$/, ' min').replace(/ hours?$/, ' hr'));
// "Ritual · Conc · 10 min" / "仪式 · 专注 · 10分钟"
const spellRemark = s => [s.ritual && tx('仪式', 'Ritual'), s.concentration && tx('专注', 'Conc'), shortDuration(s)].filter(Boolean).join(' · ');
const spellComps = s => ['v', 's', 'm'].filter(c => s.components[c]).map(c => tx({ v: '声', s: '姿', m: '材' }[c], c.toUpperCase())).join(tx('·', ', '));
const spellFullText = s => [t(s.materials) && `${tx('材料：', 'Material: ')}${t(s.materials)}`, t(s.description), t(s.higherLevels)].filter(Boolean).join('\n');

// Key points for the list view's one-line details: attack / save (as variables, so they follow the sheet),
// damage, healing (+ spellcasting modifier where the spell adds it), upcast dice and cantrip scaling,
// plus a one-line note (spell-notes.js) or the first sentence when the spell has no damage or healing.
function spellSummary(s) {
  const plusMod = s.addSpellMod ? tx(' + 施法调整值', ' + spell mod') : '';
  const parts = [], note = window.SPELL_NOTES?.[s.id];
  if (s.attack === 'Ranged' || s.attack === 'Melee') {
    parts.push(tx(s.attack === 'Ranged' ? '远程法术攻击' : '近战法术攻击', `${s.attack} spell attack`) + ' {spell_attack}');
  }
  if (s.save) {
    const ab = t(R20U.ABILITY_NAMES[s.save]) || s.save, ok = t(s.saveSuccess);
    parts.push(tx(`${ab}豁免 DC{spell_save_dc}${ok ? `（成功：${ok}）` : ''}`, `${ab} save DC {spell_save_dc}${ok ? ` (success: ${ok})` : ''}`));
  }
  if (s.damage) parts.push(`${s.damage}${plusMod} ${t(s.damageType)}`.trim());
  if (s.damage2) parts.push(`${s.damage2} ${t(s.damageType2)}`.trim());
  if (s.healing) parts.push(tx(`治疗 ${s.healing}${plusMod}`, `Heals ${s.healing}${plusMod}`));
  else if (s.addSpellMod && !s.damage && !note) parts.push(tx('加施法调整值', 'adds spell mod'));
  if (s.upcast) parts.push(tx(`升环 +${s.upcast.count}${s.upcast.die}/环`, `Upcast +${s.upcast.count}${s.upcast.die}/slot`));
  if (s.cantripProgression === 'Cantrip Dice') parts.push(tx('5/11/17 级伤害骰增加', 'more dice at Lv5/11/17'));
  if (s.cantripProgression === 'Cantrip Beam') parts.push(tx('5/11/17 级光束增加', 'more beams at Lv5/11/17'));
  if (!s.damage && !s.healing) parts.push(note ? tx(note.zh, note.en) : t(s.description).split(/(?<=[。.])\s*|\n/)[0]);
  return parts.join(' · ');
}

// Data text for a linked spell (cards get the full description as details, the list gets the summary).
function spellDefaults(sp, kind) {
  const s = SPELL_BY_ID.get(sp.id);
  if (!s) return sp.snap ? { ...sp.snap, details: kind === 'cards' ? sp.snap.desc ?? sp.snap.details : sp.snap.details } : {};
  return {
    level: String(s.level), name: named(s.name), time: t(s.castingTime).split(/[，,]/)[0], range: t(s.range),
    comp: spellComps(s), remark: spellRemark(s), details: kind === 'cards' ? spellFullText(s) : spellSummary(s),
  };
}
const spellValues = (sp, kind) => {
  const d = sp?.id ? spellDefaults(sp, kind) : {};
  return { ...Object.fromEntries(SPELL_KEYS.map(k => [k, sp?.f[k] ?? d[k] ?? ''])), src: sp?.src ?? '' };
};
// Remark as shown: "种族特性 || 仪式 · 10分钟"; reading it back splits at the first "||".
const withSrc = (src, remark) => (src ? `${src} || ${remark}`.trim() : remark);
const splitSrc = text => { const j = text.indexOf('||'); return j < 0 ? ['', text] : [text.slice(0, j).trim(), text.slice(j + 2).trim()]; };

// ---------- drawing ----------
const MIN_PX = 8 * 96 / 72; // list cells shrink to 8pt, then wrap
const CARD_MIN_PX = 7 * 96 / 72;
function shrink(el, min) {
  el.style.fontSize = '';
  let size = parseFloat(getComputedStyle(el).fontSize);
  const over = () => (el.tagName === 'INPUT' ? el.scrollWidth > el.clientWidth : el.scrollHeight > el.clientHeight + 1);
  while (over() && size > min) el.style.fontSize = `${size = Math.max(min, size - 0.5)}px`;
}
// List row: shrink each cell to fit one line, then let the longest wrap; all cells take the tallest height.
function fitRow(row) {
  const cells = [...row.querySelectorAll('.fw')];
  cells.forEach(c => { c.style.height = ''; shrink(c, MIN_PX); });
  const h = Math.max(...cells.map(c => c.scrollHeight + c.offsetHeight - c.clientHeight));
  cells.forEach(c => { if (h > c.offsetHeight) c.style.height = `${h}px`; });
  autoGrow(row.querySelector('.note'));
}
const fitNode = node => (node.classList.contains('card') ? node.querySelectorAll('.fit, .nm').forEach(el => shrink(el, CARD_MIN_PX)) : fitRow(node));

function spellCell(tag, cls, k, raw, i) {
  const c = mk(tag, { className: cls });
  if (tag === 'textarea') c.rows = 1;
  c.dataset.k = k;
  c.setAttribute('aria-label', `Spell ${i + 1} ${SPELL_ARIA[k]}`);
  setRaw(c, raw);
  return c;
}
const spellMenuBtn = i => {
  const b = mk('button', { type: 'button', className: 'sp-menu', textContent: '⋮', title: tx('法术操作', 'Spell actions') });
  b.setAttribute('aria-label', `Spell ${i + 1} actions`);
  return b;
};
// Move handle (right side): drag to move, click for move up/down, insert, sort.
const spellMoveBtn = i => {
  const b = mk('button', { type: 'button', className: 'sp-menu sp-move', textContent: '⠿', draggable: true, title: tx('拖动移动 / 点击排序', 'Drag to move / click to reorder') });
  b.setAttribute('aria-label', `Spell ${i + 1} move`);
  return b;
};
const spellDot = (sp, i) => {
  const d = mk('input', { type: 'checkbox', className: 'circ dot', checked: !!sp?.m, title: tx('点击：标记 / 长按：选颜色', 'Click: mark / hold: pick colour') });
  if (typeof sp?.m === 'string') d.style.setProperty('--dot', sp.m);
  d.setAttribute('aria-label', `Spell ${i + 1} marker`);
  return d;
};
const listHead = () => mk('div', { className: 'sp head' }, mk('span'), ...['LV', 'Name', 'Casting time', 'Range', 'Components', 'Remark'].map(h => mk('span', { textContent: L(h) })));

function listRow(sp, i) {
  const v = spellValues(sp, 'list');
  const row = mk('div', { className: `sp${sp?.id ? ' linked' : ''}${sp?.brk ? ' brk' : ''}` }, spellMenuBtn(i), spellMoveBtn(i), spellDot(sp, i),
    ...['level', 'name', 'time', 'range', 'comp'].map(k => spellCell('textarea', 'c fw', k, v[k], i)),
    spellCell('textarea', 'c fw', 'remark', withSrc(v.src, v.remark), i),
    spellCell('textarea', 'note', 'details', v.details, i));
  row.dataset.i = i;
  return row;
}
function spellCard(sp, i) {
  const v = spellValues(sp, 'cards');
  const pr = (k, label) => mk('div', { className: 'pr' }, mk('span', { textContent: L(label) }), spellCell('input', 'fit', k, v[k], i));
  const card = mk('div', { className: `card${sp?.id ? ' linked' : ''}${sp?.brk ? ' brk' : ''}` },
    mk('div', { className: 'ch' }, mk('label', { className: 'lv' }, mk('span', { textContent: L('LV') }), spellCell('input', '', 'level', v.level, i)),
      spellCell('input', 'nm', 'name', v.name, i), spellMoveBtn(i), spellMenuBtn(i), spellDot(sp, i)),
    pr('time', 'Casting time'), pr('range', 'Range'), pr('comp', 'Components'),
    // remark and details share the card's text area: first line = remark
    Object.assign(spellCell('textarea', '', 'desc', v.remark || v.src ? `${withSrc(v.src, v.remark)}\n${v.details}` : v.details, i),
      { placeholder: tx('第一行 = 备注（例如 专注·1分钟）\n之后 = 法术说明', 'Line 1 = remark (e.g. Concentration · 1 min)\nNext lines = description') }));
  card.dataset.i = i;
  return card;
}

const p2Spells = document.querySelector('.p2 .spells'), p3Spells = document.querySelector('.p3 .spells');
const pageTools = document.getElementById('page-tools');

function renderSpells() {
  const kind = spellKind(), arr = spellArr();
  const act = document.activeElement?.closest?.('.spells [data-i]:not([data-at])') && document.activeElement;
  const refocus = act && [act.closest('[data-i]').dataset.i, act.dataset.k];
  document.body.dataset.layout = spellState.layout;
  document.querySelectorAll('.page.extra').forEach(p => p.remove());

  const prep = (b, first) => {
    b.className = `spells ${kind}`;
    b.replaceChildren();
    // "↕ Sort" beside the box title (screen only), redrawn so it follows the language
    const h = b.parentElement.querySelector('h3');
    h.querySelector('.sp-sort')?.remove();
    h.append(mk('button', { type: 'button', className: 'sp-sort', textContent: tx('↕ 排序', '↕ Sort'), title: tx('全部按环阶排序', 'Sort all by level') }));
    if (kind === 'cards') { b.style.setProperty('--cols', first ? 3 : 4); b.style.setProperty('--rows', first ? 2 : 5); }
    else b.append(listHead());
  };
  const boxes = [p2Spells, p3Spells];
  prep(p2Spells, true); prep(p3Spells, false);
  const box = n => boxes[n] || (boxes[n] = addSpellPage(prep));
  const cap = n => (kind === 'cards' ? (n === 0 ? 6 : 20) : Infinity);
  const count = b => b.querySelectorAll(':scope > [data-i]').length;
  const fits = b => b.clientHeight === 0 || b.scrollHeight <= b.clientHeight + 1;
  // Adds the node to page n's spell area; false (and removed) when it doesn't fit there.
  const place = (n, node) => {
    const b = box(n);
    b.append(node);
    fitNode(node);
    if ((count(b) <= cap(n) && fits(b)) || count(b) === 1) return true; // a spell taller than a page stays (clipped)
    node.remove();
    return false;
  };
  const make = (sp, i) => (kind === 'cards' ? spellCard(sp, i) : listRow(sp, i));

  let n = 0, i = 0;
  for (; i < arr.length; i++) {
    if (arr[i]?.brk && count(box(n))) {
      // page break: blank rows fill this page; data-at marks them as slots before spell i (see realize)
      for (let k = 0; k < 80; k++) { const f = make(null, i + k); f.dataset.at = i; if (!place(n, f)) break; }
      n++;
    }
    const node = make(arr[i], i);
    while (!place(n, node)) n++;
  }
  for (let k = boxes.length, end = k + spellState.extraPages; k < end; k++) box(k); // pages added with "+ Add spell page"
  for (; n < boxes.length; n++) for (let guard = 0; guard < 80 && place(n, make(null, i)); guard++) i++; // empty rows fill the rest

  const last = boxes.at(-1);
  last.closest('.page').after(pageTools);
  document.getElementById('page-del').hidden = !(spellState.extraPages && [...last.querySelectorAll(':scope > [data-i]')].every(r => +r.dataset.i >= arr.length));
  if (refocus) document.querySelector(`.spells [data-i="${refocus[0]}"]:not([data-at]) [data-k="${refocus[1]}"]`)?.focus({ preventScroll: true });
}

function addSpellPage(prep) {
  const spells = mk('div', { className: 'spells' });
  const page = mk('section', { className: 'page p3 extra' }, mk('div', { className: 'box' }, mk('h3', { textContent: L('Spell') }), spells));
  [...document.querySelectorAll('.page')].at(-1).after(page);
  prep(spells, false);
  return spells;
}
document.getElementById('page-add').addEventListener('click', () => {
  spellState.extraPages++;
  renderSpells();
  pageTools.previousElementSibling.scrollIntoView({ behavior: 'smooth' });
});
document.getElementById('page-del').addEventListener('click', () => {
  spellState.extraPages = Math.max(0, spellState.extraPages - 1);
  renderSpells();
});

// ---------- editing ----------
function setSpellKey(sp, k, v, kind) {
  const def = sp.id ? spellDefaults(sp, kind)[k] ?? '' : '';
  if (v === '' || (sp.id && v === def)) delete sp.f[k];
  else sp.f[k] = v;
}

function setRemark(sp, text, kind) {
  const [src, remark] = splitSrc(text);
  if (src) sp.src = src; else delete sp.src;
  setSpellKey(sp, 'remark', remark, kind);
}

// A blank row before a page break stands for a slot that isn't in the list yet: using it inserts
// blank entries before the break spell so this row becomes a real one. Returns how many were inserted.
function realize(row) {
  if (row.dataset.at === undefined) return 0;
  const at = +row.dataset.at, k = +row.dataset.i - at + 1;
  spellArr().splice(at, 0, ...Array(k).fill(null));
  // the other slots of this break: those up to this row are now real, the rest now sit before spell i + 1
  for (const f of document.querySelectorAll(`.spells [data-at="${at}"]`)) {
    if (+f.dataset.i <= +row.dataset.i) delete f.dataset.at; else f.dataset.at = +row.dataset.i + 1;
  }
  return k;
}

// Holding a spell's dot opens a colour menu; the click that ends the hold doesn't toggle it.
const DOT_COLORS = [['#c01c28', '红', 'Red'], ['#e66100', '橙', 'Orange'], ['#26a269', '绿', 'Green'], ['#1a5fb4', '蓝', 'Blue'], ['#813d9c', '紫', 'Purple']];
let dotHold = null, dotHeld = false;
document.addEventListener('pointerdown', e => {
  const dot = e.target.closest?.('.spells .dot');
  if (!dot || e.button !== 0) return;
  dotHeld = false;
  dotHold = setTimeout(() => {
    dotHeld = true;
    const row = dot.closest('[data-i]');
    const set = m => () => {
      realize(row);
      const arr = spellArr(), i = +row.dataset.i;
      while (arr.length <= i) arr.push(null);
      const sp = arr[i] ||= { f: {} };
      if (m) sp.m = m; else delete sp.m;
      if (!sp.id && !sp.m && !sp.src && !Object.keys(sp.f).length) arr[i] = null;
      trimArr(arr);
      renderSpells();
    };
    menuPop(dot, [[tx('● 黑（默认）', '● Black (default)'), set(true)],
      ...DOT_COLORS.map(([c, zh, en]) => [`● ${tx(zh, en)}`, set(c)]), [tx('○ 取消标记', '○ Clear'), set(null)]]);
    popEl.querySelectorAll('button').forEach((b, k) => { if (k && k <= DOT_COLORS.length) b.style.color = DOT_COLORS[k - 1][0]; });
  }, 500);
});
for (const t of ['pointerup', 'pointercancel', 'pointerleave']) document.addEventListener(t, () => clearTimeout(dotHold), true);
document.addEventListener('click', e => { if (dotHeld && e.target.closest?.('.spells .dot')) { e.preventDefault(); dotHeld = false; } }, true);

document.addEventListener('change', e => {
  const tgt = e.target, row = tgt.closest?.('.spells [data-i]');
  if (!row) return;
  realize(row);
  const kind = spellKind(), arr = spellArr(), i = +row.dataset.i;
  while (arr.length <= i) arr.push(null);
  const sp = arr[i] ||= { f: {} };
  if (tgt.type === 'checkbox') { if (tgt.checked) sp.m = true; else delete sp.m; }
  else if (tgt.dataset.k === 'desc') {
    const v = tgt.value, nl = v.indexOf('\n');
    setRemark(sp, nl < 0 ? '' : v.slice(0, nl), kind);
    setSpellKey(sp, 'details', nl < 0 ? v : v.slice(nl + 1), kind);
  } else if (tgt.dataset.k === 'remark') setRemark(sp, tgt.value.replace(/\n/g, ' '), kind);
  else setSpellKey(sp, tgt.dataset.k, tgt.matches('.fw') ? tgt.value.replace(/\n/g, ' ') : tgt.value, kind);
  if (!sp.id && !sp.m && !sp.src && !Object.keys(sp.f).length) arr[i] = null;
  trimArr(arr);
  setTimeout(renderSpells); // after focus has moved, so it can be put back
});
document.addEventListener('input', e => {
  if (e.target.matches?.('.spells .fw')) fitRow(e.target.closest('.sp'));
  else if (e.target.matches?.('.spells .fit, .spells .nm')) shrink(e.target, CARD_MIN_PX);
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('.spells .fw')) e.preventDefault(); });

// ---------- ⋮ menu (left): pick / source / unlink / discard. ⠿ handle (right): move / insert, drag to move; ↕ by the title sorts all ----------
const SOURCES = [['种族特性', 'Species'], ['起源特性', 'Origin feat'], ['专长', 'Feat'], ['物品', 'Item']];
// Moves spell i so it lands at position to (an index in the list before the move).
function moveSpell(from, to) {
  const arr = spellArr();
  while (arr.length <= Math.max(from, to)) arr.push(null);
  const [sp] = arr.splice(from, 1);
  arr.splice(to > from ? to - 1 : to, 0, sp);
  trimArr(arr);
  renderSpells();
}
// Sorted by level (stable; spells without a level go last), blank rows removed.
function sortSpells() {
  const kind = spellKind(), lvOf = sp => toNum(spellValues(sp, kind).level) ?? 99;
  spellState[kind] = spellArr().filter(Boolean).sort((x, y) => lvOf(x) - lvOf(y));
  spellState[kind].forEach(sp => delete sp.brk); // old page breaks would land mid-list after sorting
  renderSpells();
}

document.addEventListener('click', e => {
  const btn = e.target.closest?.('.sp-menu');
  if (!btn) return;
  const row = btn.closest('[data-i]'), i = +row.dataset.i, arr = spellArr(), slot = row.dataset.at !== undefined;
  const sp = slot ? null : arr[i], last = arr.length - 1;
  const go = fn => () => { realize(row); fn(); }; // a blank slot before a page break becomes real first
  if (btn.classList.contains('sp-move')) return menuPop(btn, [
    [tx('⬆ 上移', '⬆ Move up'), () => moveSpell(i, i - 1), { disabled: slot || i === 0 }],
    [tx('⬇ 下移', '⬇ Move down'), () => moveSpell(i, i + 2), { disabled: slot || i >= last }],
    [tx('➕ 在上方插入空行', '➕ Insert blank row above'), () => { arr.splice(i, 0, null); renderSpells(); }, { disabled: slot || i > last }],
    [sp?.brk ? tx('✕ 不再从新页开始', "✕ Don't start a new page") : tx('⤓ 从新页开始', '⤓ Start on a new page'),
      () => { if (sp.brk) delete sp.brk; else sp.brk = true; renderSpells(); }, { disabled: !sp }],
  ]);
  menuPop(btn, [
    [tx('📖 选择法术…', '📖 Pick spell…'), go(() => openSpellPicker(i))],
    // anchored to the row: the ⋮ button hides once the menu closes
    [tx('🏷 来源…', '🏷 Source…'), () => menuPop(row, [
      ...SOURCES.map(([zh, en]) => [tx(zh, en), () => { arr[i].src = tx(zh, en); renderSpells(); }]),
      [tx('✕ 清除来源', '✕ No source'), () => { delete arr[i].src; renderSpells(); }, { disabled: !sp?.src }],
    ]), { disabled: !sp }],
    [tx('🔗 取消关联（保留文字）', '🔗 Unlink from data (keep text)'), () => unlinkSpell(i), { disabled: !sp?.id }],
    [tx('🗑 丢弃法术', '🗑 Discard spell'), () => {
      const name = spellValues(sp, spellKind()).name.trim() || tx('此法术', 'this spell');
      confirmPop(row, [tx('丢弃 ', 'Discard '), mk('b', { textContent: name }), tx('？', '?')], () => { arr[i] = null; trimArr(arr); renderSpells(); });
    }, { danger: true, disabled: !sp }],
  ]);
});

document.addEventListener('click', e => {
  const btn = e.target.closest?.('.sp-sort');
  if (!btn) return;
  if (!spellArr().some(Boolean)) return R20U.toast(tx('还没有法术', 'No spells yet'));
  confirmPop(btn, [tx('按环阶排序全部法术？空行会被移除。', 'Sort all spells by level? Blank rows are removed.')], sortSpells);
});

// Drag the ⠿ handle onto another row/card: drops before it (upper half) or after it (lower half).
let dragFrom = null;
const dropSpot = (e, node) => { const r = node.getBoundingClientRect(); return node.classList.contains('card') ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2; };
const clearDrop = () => document.querySelectorAll('.drop-before, .drop-after').forEach(n => n.classList.remove('drop-before', 'drop-after'));
document.addEventListener('dragstart', e => {
  const btn = e.target.closest?.('.sp-move');
  if (!btn) return;
  if (btn.closest('[data-at]')) return e.preventDefault(); // blank slot before a page break: nothing to move
  dragFrom = +btn.closest('[data-i]').dataset.i;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', '');
  closePop();
});
document.addEventListener('dragover', e => {
  const node = dragFrom !== null && e.target.closest?.('.spells [data-i]');
  if (!node) return;
  e.preventDefault();
  clearDrop();
  node.classList.add(dropSpot(e, node) ? 'drop-after' : 'drop-before');
});
document.addEventListener('drop', e => {
  const node = dragFrom !== null && e.target.closest?.('.spells [data-i]');
  if (!node) return;
  e.preventDefault();
  let from = dragFrom;
  const at = node.dataset.at === undefined ? Infinity : +node.dataset.at, added = realize(node);
  if (from >= at) from += added;
  const to = +node.dataset.i + (dropSpot(e, node) ? 1 : 0);
  dragFrom = null;
  clearDrop();
  if (to !== from && to !== from + 1) moveSpell(from, to);
});
document.addEventListener('dragend', () => { dragFrom = null; clearDrop(); });

function unlinkSpell(i) {
  const arr = spellArr(), sp = arr[i], v = spellValues(sp, spellKind());
  sp.f = Object.fromEntries(SPELL_KEYS.filter(k => v[k]).map(k => [k, v[k]]));
  delete sp.id;
  delete sp.snap;
  renderSpells();
}

function openSpellPicker(i) {
  const kind = spellKind(), arr = spellArr(), cur = arr[i];
  // A level already on the row/card preselects that level chip (戏法 / 1环 ... 9环).
  const lv = cur ? toNum(spellValues(cur, kind).level) : null;
  const items = [...DATA.spells].sort((a, b) => a.level - b.level || byName(a, b));
  if (!items.length) return noData();
  const nameOf = sp => SPELL_BY_ID.get(sp?.id)?.name.zh;
  const cls = currentClass(), detected = cls && R20U.SPELL_CLASSES.includes(cls.en) ? [cls.en] : [];
  const view = R20U.spellView;
  R20U.openPicker({
    ...pickerBase(),
    module: 'spells',
    css: view.CSS + '.lvl { margin-left: 8px; font-size: 11px; color: #fff; background: #555; border-radius: 8px; padding: 0 6px; }'
      + '.chips .chiprow:first-child { padding-bottom: 5px; margin-bottom: 5px; border-bottom: 1px dashed #ddd; }',
    title: { zh: '选择法术', en: 'Pick a spell' },
    items,
    text: view.TEXT,
    renderRow: (s, ctx) => {
      const r = view.renderRow(s, ctx);
      r.line1.unshift(R20U.span('lvl', s.level ? tx(`${s.level}环`, `Lv${s.level}`) : tx('戏法', 'Cantrip')));
      return r;
    },
    renderDetails: view.renderDetails,
    filters: [{
      options: Array.from({ length: 10 }, (_, n) => ({ key: String(n), label: n ? { zh: `${n}环`, en: `Lv${n}` } : { zh: '戏法', en: 'Cantrip' } })),
      selected: lv !== null && lv >= 0 && lv <= 9 ? [String(lv)] : [],
      test: (s, sel) => sel.has(String(s.level)),
    }],
    chips: {
      options: R20U.SPELL_CLASSES.map(c => ({ key: c, label: R20U.CLASS_NAMES[c] })),
      selected: detected,
      detected,
      test: (s, sel) => s.classes?.some(c => sel.has(c)),
    },
    currentName: nameOf(cur) || '',
    chosenNames: arr.filter((sp, j) => j !== i).map(nameOf).filter(Boolean),
    onPick: s => {
      while (arr.length <= i) arr.push(null);
      arr[i] = { id: s.id, f: {}, ...(cur?.m && { m: true }) };
      renderSpells();
    },
  });
}

// ---------- layout / view settings ----------
const layoutSel = document.getElementById('layout-opt'), svCards = document.getElementById('sv-cards'), svList = document.getElementById('sv-list');
const convertBox = document.getElementById('convert-opt');
try { convertBox.checked = localStorage.getItem('sheet.convert') !== '0'; } catch { /* storage blocked */ }
convertBox.addEventListener('change', () => { try { localStorage.setItem('sheet.convert', convertBox.checked ? '1' : '0'); } catch { /* ignore */ } });

function syncSettings() {
  layoutSel.value = spellState.layout;
  svCards.checked = spellState.view === 'cards';
  svList.checked = spellState.view === 'list';
  svCards.disabled = svList.disabled = spellState.layout !== 'alt';
}

// Sorted by level; the list gets a blank row between levels.
function convertSpells(arr, from, to) {
  const lvOf = sp => toNum(spellValues(sp, from).level) ?? 99;
  const items = arr.filter(Boolean).map(sp => structuredClone(sp)).sort((a, b) => lvOf(a) - lvOf(b));
  if (to === 'cards') return items;
  return items.flatMap((sp, j) => (j && lvOf(sp) !== lvOf(items[j - 1]) ? [null, sp] : [sp]));
}

function setSpellLayout(layout, view, anchor) {
  const from = spellKind(), to = layout === 'alt' ? view : 'list';
  const apply = convert => {
    Object.assign(spellState, { layout, view });
    if (convert) spellState[to] = convertSpells(spellState[from], from, to);
    syncSettings();
    renderSpells();
  };
  const has = k => spellState[k].some(Boolean);
  if (to === from || !convertBox.checked || !has(from)) return apply(false);
  if (!has(to)) return apply(true);
  syncSettings(); // undo the click until answered; clicking outside cancels
  const what = to === 'cards' ? tx('法术卡', 'card view') : tx('法术列表', 'list view');
  confirmPop(anchor, [tx(`${what}已有法术。用当前的法术替换？`, `The ${what} already has spells. Replace them with these?`)], () => apply(true), () => apply(false));
}
layoutSel.addEventListener('change', () => setSpellLayout(layoutSel.value, spellState.view, layoutSel));
svCards.addEventListener('change', () => setSpellLayout('alt', 'cards', svCards.parentElement));
svList.addEventListener('change', () => setSpellLayout('alt', 'list', svList.parentElement));
langSelect.addEventListener('change', renderSpells);

// ---------- save / load (character.js) ----------
function getSpellState() {
  const save = sp => {
    if (!sp) return null;
    const o = {};
    if (sp.id) o.id = sp.id;
    if (Object.keys(sp.f).length) o.f = { ...sp.f };
    if (sp.m) o.m = sp.m;
    if (sp.src) o.src = sp.src;
    if (sp.brk) o.brk = true;
    const s = SPELL_BY_ID.get(sp.id);
    if (s && !s.srd52) o.snap = { ...spellDefaults(sp, 'list'), desc: spellDefaults(sp, 'cards').details };
    else if (!s && sp.snap) o.snap = sp.snap;
    return o;
  };
  const { layout, view, extraPages, list, cards } = spellState;
  return { layout, view, extraPages, spells: { list: list.map(save), cards: cards.map(save) } };
}

// Accepts saved (possibly hand-edited or foreign) data: keeps only known keys with string values.
function setSpellState(d = {}) {
  const str = v => typeof v === 'string';
  const clean = sp => {
    if (!sp || typeof sp !== 'object') return null;
    const o = { f: {} };
    for (const k of SPELL_KEYS) if (str(sp.f?.[k]) && sp.f[k] !== '') o.f[k] = sp.f[k];
    if (str(sp.id)) o.id = sp.id;
    if (sp.m === true || /^#[0-9a-f]{6}$/i.test(sp.m)) o.m = sp.m;
    if (str(sp.src) && sp.src.trim()) o.src = sp.src.trim();
    if (sp.brk === true) o.brk = true;
    if (o.id && sp.snap && typeof sp.snap === 'object') {
      o.snap = Object.fromEntries([...SPELL_KEYS, 'desc'].filter(k => str(sp.snap[k])).map(k => [k, sp.snap[k]]));
    }
    return o.id || o.m || o.src || Object.keys(o.f).length ? o : null;
  };
  const arr = a => trimArr((Array.isArray(a) ? a : []).slice(0, 500).map(clean));
  spellState.layout = d.layout === 'alt' ? 'alt' : 'classic';
  spellState.view = d.view === 'cards' ? 'cards' : 'list';
  spellState.extraPages = Math.min(20, Math.max(0, Math.floor(+d.extraPages) || 0));
  spellState.list = arr(d.spells?.list);
  spellState.cards = arr(d.spells?.cards);
  syncSettings();
  renderSpells();
}

syncSettings();
renderSpells();
document.fonts.ready.then(renderSpells); // row heights depend on the handwriting font
