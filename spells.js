// Spells: one ordered list per view (list rows / cards), drawn by this file onto pages 2, 3 and extra spell pages.
// A spell is { id?, f, m?, snap? }:
// - id: spell data id when linked; linked fields follow the data in the current language.
// - f: typed text per field (level, name, time, range, comp, remark, details); for a linked spell only the
//   fields that differ from the data. Emptying a linked field brings the data text back (type a space to blank it).
// - m: marker ticked. snap: the data text, kept for spells outside SRD 5.2 so other devices without data.js can show them.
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
  return Object.fromEntries(SPELL_KEYS.map(k => [k, sp?.f[k] ?? d[k] ?? '']));
};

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
const spellDot = (sp, i) => {
  const d = mk('input', { type: 'checkbox', className: 'circ dot', checked: !!sp?.m });
  d.setAttribute('aria-label', `Spell ${i + 1} marker`);
  return d;
};
const listHead = () => mk('div', { className: 'sp head' }, mk('span'), ...['LV', 'Name', 'Casting time', 'Range', 'Components', 'Remark'].map(h => mk('span', { textContent: L(h) })));

function listRow(sp, i) {
  const v = spellValues(sp, 'list');
  const row = mk('div', { className: `sp${sp?.id ? ' linked' : ''}` }, spellMenuBtn(i), spellDot(sp, i),
    ...['level', 'name', 'time', 'range', 'comp', 'remark'].map(k => spellCell('textarea', 'c fw', k, v[k], i)),
    spellCell('textarea', 'note', 'details', v.details, i));
  row.dataset.i = i;
  return row;
}
function spellCard(sp, i) {
  const v = spellValues(sp, 'cards');
  const pr = (k, label) => mk('div', { className: 'pr' }, mk('span', { textContent: L(label) }), spellCell('input', 'fit', k, v[k], i));
  const card = mk('div', { className: `card${sp?.id ? ' linked' : ''}` },
    mk('div', { className: 'ch' }, mk('label', { className: 'lv' }, mk('span', { textContent: L('LV') }), spellCell('input', '', 'level', v.level, i)),
      spellCell('input', 'nm', 'name', v.name, i), spellMenuBtn(i), spellDot(sp, i)),
    pr('time', 'Casting time'), pr('range', 'Range'), pr('comp', 'Components'),
    // remark and details share the card's text area: first line = remark
    spellCell('textarea', '', 'desc', v.remark ? `${v.remark}\n${v.details}` : v.details, i));
  card.dataset.i = i;
  return card;
}

const p2Spells = document.querySelector('.p2 .spells'), p3Spells = document.querySelector('.p3 .spells');
const pageTools = document.getElementById('page-tools');

function renderSpells() {
  const kind = spellKind(), arr = spellArr();
  const act = document.activeElement?.closest?.('.spells [data-i]') && document.activeElement;
  const refocus = act && [act.closest('[data-i]').dataset.i, act.dataset.k];
  document.body.dataset.layout = spellState.layout;
  document.querySelectorAll('.page.extra').forEach(p => p.remove());

  const prep = (b, first) => {
    b.className = `spells ${kind}`;
    b.replaceChildren();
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
  for (; i < arr.length; i++) { const node = make(arr[i], i); while (!place(n, node)) n++; }
  for (let k = boxes.length, end = k + spellState.extraPages; k < end; k++) box(k); // pages added with "+ Add spell page"
  for (; n < boxes.length; n++) for (let guard = 0; guard < 80 && place(n, make(null, i)); guard++) i++; // empty rows fill the rest

  const last = boxes.at(-1);
  last.closest('.page').after(pageTools);
  document.getElementById('page-del').hidden = !(spellState.extraPages && [...last.querySelectorAll(':scope > [data-i]')].every(r => +r.dataset.i >= arr.length));
  if (refocus) document.querySelector(`.spells [data-i="${refocus[0]}"] [data-k="${refocus[1]}"]`)?.focus({ preventScroll: true });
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

document.addEventListener('change', e => {
  const tgt = e.target, row = tgt.closest?.('.spells [data-i]');
  if (!row) return;
  const kind = spellKind(), arr = spellArr(), i = +row.dataset.i;
  while (arr.length <= i) arr.push(null);
  const sp = arr[i] ||= { f: {} };
  if (tgt.type === 'checkbox') { if (tgt.checked) sp.m = true; else delete sp.m; }
  else if (tgt.dataset.k === 'desc') {
    const v = tgt.value, nl = v.indexOf('\n');
    setSpellKey(sp, 'remark', nl < 0 ? '' : v.slice(0, nl), kind);
    setSpellKey(sp, 'details', nl < 0 ? v : v.slice(nl + 1), kind);
  } else setSpellKey(sp, tgt.dataset.k, tgt.matches('.fw') ? tgt.value.replace(/\n/g, ' ') : tgt.value, kind);
  if (!sp.id && !sp.m && !Object.keys(sp.f).length) arr[i] = null;
  trimArr(arr);
  setTimeout(renderSpells); // after focus has moved, so it can be put back
});
document.addEventListener('input', e => {
  if (e.target.matches?.('.spells .fw')) fitRow(e.target.closest('.sp'));
  else if (e.target.matches?.('.spells .fit, .spells .nm')) shrink(e.target, CARD_MIN_PX);
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('.spells .fw')) e.preventDefault(); });

// ---------- ⋮ menu: pick / unlink / discard ----------
document.addEventListener('click', e => {
  const btn = e.target.closest?.('.sp-menu');
  if (!btn) return;
  const row = btn.closest('[data-i]'), i = +row.dataset.i, arr = spellArr(), sp = arr[i];
  menuPop(btn, [
    [tx('📖 选择法术…', '📖 Pick spell…'), () => openSpellPicker(i)],
    [tx('🔗 取消关联（保留文字）', '🔗 Unlink from data (keep text)'), () => unlinkSpell(i), { disabled: !sp?.id }],
    [tx('🗑 丢弃法术', '🗑 Discard spell'), () => {
      const name = spellValues(sp, spellKind()).name.trim() || tx('此法术', 'this spell');
      // anchored to the row: the ⋮ button hides once the menu closes
      confirmPop(row, [tx('丢弃 ', 'Discard '), mk('b', { textContent: name }), tx('？', '?')], () => { arr[i] = null; trimArr(arr); renderSpells(); });
    }, { danger: true, disabled: !sp }],
  ]);
});

function unlinkSpell(i) {
  const arr = spellArr(), sp = arr[i], v = spellValues(sp, spellKind());
  sp.f = Object.fromEntries(Object.entries(v).filter(([, x]) => x));
  delete sp.id;
  delete sp.snap;
  renderSpells();
}

function openSpellPicker(i) {
  const kind = spellKind(), arr = spellArr(), cur = arr[i];
  // A level already on the row/card narrows the list, like the extension's per-level sections.
  const lv = cur ? toNum(spellValues(cur, kind).level) : null;
  const items = DATA.spells.filter(s => lv === null || s.level === lv).sort((a, b) => a.level - b.level || byName(a, b));
  if (!items.length) return noData();
  const nameOf = sp => SPELL_BY_ID.get(sp?.id)?.name.zh;
  const detected = currentClass && R20U.SPELL_CLASSES.includes(currentClass.en) ? [currentClass.en] : [];
  const view = R20U.spellView;
  R20U.openPicker({
    ...pickerBase(),
    module: 'spells',
    css: view.CSS + '.lvl { margin-left: 8px; font-size: 11px; color: #fff; background: #555; border-radius: 8px; padding: 0 6px; }',
    title: lv === null ? { zh: '选择法术', en: 'Pick a spell' } : lv === 0 ? { zh: '选择戏法', en: 'Pick a cantrip' } : { zh: `选择 ${lv} 环法术`, en: `Pick a level ${lv} spell` },
    items,
    text: view.TEXT,
    renderRow: (s, ctx) => {
      const r = view.renderRow(s, ctx);
      r.line1.unshift(R20U.span('lvl', s.level ? tx(`${s.level}环`, `Lv${s.level}`) : tx('戏法', 'Cantrip')));
      return r;
    },
    renderDetails: view.renderDetails,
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
    if (sp.m) o.m = true;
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
    if (sp.m === true) o.m = true;
    if (o.id && sp.snap && typeof sp.snap === 'object') {
      o.snap = Object.fromEntries([...SPELL_KEYS, 'desc'].filter(k => str(sp.snap[k])).map(k => [k, sp.snap[k]]));
    }
    return o.id || o.m || Object.keys(o.f).length ? o : null;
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
