// Auto-fill derived numbers using D&D 2024 (XPHB) rules:
// ability modifiers, saving throws, skills, passive perception, initiative,
// proficiency bonus (from Level) and spellcasting stats.
// Pickers (class, race, background, feat, spell) use the Roll20 Utils extension picker (vendor/)
// with data from classes.js and data.js (built by tools/build-data.js).
// Derived fields stay editable; they are recalculated when a source field changes.
// Spells: spells.js. Variables and formulas: vars.js.

const field = label => document.querySelector(`[aria-label="${label}"]`);
const ABILITIES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];
// Accepts English short/long names and Chinese names in "Spellcasting ability".
const ABILITY_ALIAS = { str: 0, dex: 1, con: 2, int: 3, wis: 4, cha: 5, 力量: 0, 敏捷: 1, 体质: 2, 智力: 3, 感知: 4, 魅力: 5 };

const toNum = v => { const m = String(v).match(/[+-]?\d+/); return m ? +m[0] : null; };
const signed = n => (n >= 0 ? '+' : '') + n;

// Proficiency toggle in front of each save/skill: none -> proficient -> expertise (skills only) -> none.
document.querySelectorAll('.sv .line, .sk .line').forEach(line => {
  const isSkill = !!line.closest('.sk');
  const name = line.querySelector('input').getAttribute('aria-label');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pf';
  btn.dataset.p = '0';
  btn.title = isSkill ? 'Click: proficient / expertise / none' : 'Click: proficient / none';
  btn.setAttribute('aria-label', `${name} proficiency: none`);
  btn.addEventListener('click', () => {
    btn.dataset.p = (+btn.dataset.p + 1) % (isSkill ? 3 : 2);
    btn.setAttribute('aria-label', `${name} proficiency: ${['none', 'proficient', 'expertise'][btn.dataset.p]}`);
    update();
  });
  line.prepend(btn);
});

// Saves, skills, passive perception and initiative from the modifiers and proficiency bonus.
// Proficiency bonus, modifiers and spell stats are formulas (vars.js); refreshTemplates() shows their results first.
function update() {
  refreshTemplates();
  const shown = label => toNum(renderField(field(label)).text); // the result, also while the field shows its formula
  const pb = shown('Proficiency bonus') ?? 2;
  for (const ab of ABILITIES) {
    const mod = shown(`${ab} modifier`);
    if (mod === null) continue; // leave this ability's fields alone until it has a modifier
    field(`${ab} score`).closest('.ab').querySelectorAll('.line').forEach(line => {
      const input = line.querySelector('input'), { total, err, has } = lineTotal(line, mod, pb); // bonus rows + features (vars.js)
      input.value = signed(total);
      input.classList.toggle('has-bonus', has);
      input.classList.toggle('tpl-err', !!err);
      input.title = err;
      if (line.querySelector('input').getAttribute('aria-label') === 'Perception') {
        field('Passive perception').value = 10 + total;
      }
    });
  }
  const dex = shown('Dexterity modifier');
  if (dex !== null) field('Initiative').value = signed(dex);
}

document.addEventListener('input', e => { if (e.target.closest?.('.page')) update(); });

// ---------- pickers (UI: vendor/picker.js + views from the Roll20 Utils extension) ----------
const DATA = window.SHEET_DATA || { spells: [], feats: [], backgrounds: [], species: [] };

// Screen-only preferences, remembered in this browser: picker language and the EN/中 toggle.
const prefs = { lang: 'zh', showAlt: true };
try {
  prefs.lang = localStorage.getItem('sheet.lang') === 'en' ? 'en' : 'zh';
  prefs.showAlt = localStorage.getItem('sheet.showAlt') !== '0';
} catch { /* storage blocked: keep defaults */ }
const savePref = (key, value) => {
  prefs[key] = value;
  try { localStorage.setItem(`sheet.${key}`, key === 'showAlt' ? (value ? '1' : '0') : value); } catch { /* ignore */ }
};
const langSelect = document.getElementById('lang-opt');
langSelect.value = prefs.lang;
langSelect.addEventListener('change', () => savePref('lang', langSelect.value));

// Settings panel: the triangle hides/shows it; remembered in this browser.
const voToggle = document.querySelector('.vo-toggle');
const setPanel = open => {
  voToggle.closest('.view-opt').classList.toggle('collapsed', !open);
  voToggle.setAttribute('aria-expanded', open);
  voToggle.textContent = open ? '▶' : '◀';
  try { localStorage.setItem('sheet.panel', open ? '1' : '0'); } catch { /* ignore */ }
};
let panelOpen = true;
try { panelOpen = localStorage.getItem('sheet.panel') !== '0'; } catch { /* storage blocked */ }
setPanel(panelOpen);
voToggle.addEventListener('click', () => setPanel(voToggle.getAttribute('aria-expanded') !== 'true'));

// Sheet zoom (browser zoom would scale the settings panel too); remembered in this browser.
const zoomReset = document.getElementById('zoom-reset');
let sheetZoom = 1;
const setZoom = z => {
  sheetZoom = Math.min(2, Math.max(0.5, Math.round(z * 10) / 10));
  document.documentElement.style.setProperty('--sheet-zoom', sheetZoom);
  zoomReset.textContent = `${Math.round(sheetZoom * 100)}%`;
  try { localStorage.setItem('sheet.zoom', sheetZoom); } catch { /* ignore */ }
};
try { setZoom(+localStorage.getItem('sheet.zoom') || 1); } catch { setZoom(1); }
document.getElementById('zoom-out').addEventListener('click', () => setZoom(sheetZoom - 0.1));
document.getElementById('zoom-in').addEventListener('click', () => setZoom(sheetZoom + 0.1));
zoomReset.addEventListener('click', () => setZoom(1));

const other = () => (prefs.lang === 'zh' ? 'en' : 'zh');
const t = loc => loc?.[prefs.lang] || loc?.en || '';
// Name written into the sheet: picker language, plus the other language while EN/中 is on.
const named = loc => (prefs.showAlt ? [t(loc), loc?.[other()]].filter(Boolean).join(' ') : t(loc));
const tx = (zh, en) => (prefs.lang === 'zh' ? zh : en);
const byName = (a, b) => a.name.en.localeCompare(b.name.en);
const para = (cls, text) => Object.assign(document.createElement('p'), { className: cls, textContent: text });
const hasName = (label, loc) => [loc.zh, loc.en].some(n => n && field(label).value.includes(n));
// The picker entry whose zh or en name appears in a sheet field ("火焰箭 Fire Bolt" -> Fire Bolt).
const nameIn = (value, items) => (value.trim() && items.find(it => [it.name.zh, it.name.en].some(n => n && value.includes(n)))?.name.zh) || '';
const appendText = (label, text) => {
  const ta = field(label);
  ta.value = ta.value.trim() ? `${ta.value.trim()}\n\n${text}` : text;
};
const noData = () => R20U.toast(tx('没有数据：请先运行 node tools/build-data.js', 'No data: run node tools/build-data.js first'));
const ABIL_KEYS = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
const setProf = (btn, p, name) => {
  btn.dataset.p = String(p);
  btn.setAttribute('aria-label', `${name} proficiency: ${['none', 'proficient', 'expertise'][p]}`);
};
const pickerBase = () => ({ lang: prefs.lang, showAltName: prefs.showAlt, onAltToggle: v => savePref('showAlt', v) });

// ----- class -----
const CLASSES = (window.SHEET_CLASSES || []).map(c => ({ ...c, id: c.key, name: { zh: c.zh, en: c.en } }));
let currentClass = null;

// Hit dice and spell slot totals depend on class + level.
function applyClassLevel() {
  const c = currentClass, level = toNum(field('Level').value);
  if (!c || !(level >= 1 && level <= 20)) return;
  field('Hit dice').value = `${level}d${c.hd}`;
  const row = c.slots[level - 1] || [];
  for (let i = 1; i <= 9; i++) field(`Level ${i} slots total`).value = row[i - 1] || '';
}
field('Level').addEventListener('input', applyClassLevel);

function applyClass(c) {
  currentClass = c;
  field('Class').value = named(c.name);
  // Short English names (Wis) are what the spellcasting-ability parser reads in English.
  field('Spellcasting ability').value = c.sa ? named({ zh: c.sa.zh, en: c.sa.en }) : '';
  if (!toNum(field('Level').value)) field('Level').value = 1;
  Object.keys(ABIL_KEYS).forEach(k => {
    const ab = ABIL_KEYS[k];
    setProf(field(`${ab} saving throw`).parentElement.querySelector('.pf'), c.saves.includes(k) ? 1 : 0, `${ab} saving throw`);
  });
  applyClassLevel();
  update();
}

function openClassPicker() {
  if (!CLASSES.length) return noData();
  const abil = k => t(R20U.ABILITY_NAMES[ABIL_KEYS[k]]);
  const saves = c => c.saves.map(abil).join(tx('、', ', '));
  R20U.openPicker({
    ...pickerBase(),
    module: 'classes',
    title: { zh: '选择职业', en: 'Pick a class' },
    items: CLASSES,
    text: { zh: { empty: '没有符合的职业', use: '选择此职业' }, en: { empty: 'No matching class', use: 'Use this class' } },
    renderRow: c => ({
      line1: [R20U.span('alt', `d${c.hd}`)],
      line2: [R20U.span('', `${tx('豁免：', 'Saves: ')}${saves(c)}${c.sa ? tx(` · 施法属性：${abil(c.sa.key)}`, ` · Spellcasting: ${abil(c.sa.key)}`) : ''}`)],
    }),
    renderDetails: c => ({
      rows: [[tx('生命骰', 'Hit die'), `d${c.hd}`], [tx('豁免熟练', 'Saving throws'), saves(c)], [tx('施法属性', 'Spellcasting'), c.sa ? abil(c.sa.key) : '—']],
      body: [],
    }),
    currentName: nameIn(field('Class').value, CLASSES),
    onPick: applyClass,
  });
}

// ----- spells: spells.js -----

// ----- feats -----
// Feats with variants (Magic Initiate) become one entry per variant, as in the extension.
const FEATS = DATA.feats.flatMap(f => {
  const base = { ...f, kind: 'feat' };
  delete base.variants;
  return f.variants?.length ? f.variants.map(v => ({ ...base, ...v, parentId: f.id })) : [base];
}).sort(byName);
const addFeat = f => appendText('Feats', `【${named(f.name)}】\n${R20U.traitDescription(f, prefs.lang)}`);

function openFeatPicker() {
  if (!FEATS.length) return noData();
  const view = R20U.traitView;
  R20U.openPicker({
    ...pickerBase(),
    module: 'traits',
    css: view.CSS,
    title: { zh: '选择专长', en: 'Pick a feat' },
    items: FEATS,
    text: view.TEXT,
    renderRow: view.renderRow,
    renderDetails: view.renderDetails,
    chips: { options: view.FEAT_CATEGORIES, selected: [], test: view.inCategories },
    chosenNames: FEATS.filter(f => hasName('Feats', f.name)).map(f => f.name.zh),
    onPick: addFeat,
  });
}

// ----- background -----
function applyBackground(b) {
  field('Background').value = named(b.name);
  (b.skills || []).forEach(skill => {
    const input = [...document.querySelectorAll('.sk .line input')].find(el => el.getAttribute('aria-label').toLowerCase() === skill.toLowerCase());
    const btn = input && input.parentElement.querySelector('.pf');
    if (btn && btn.dataset.p === '0') setProf(btn, 1, input.getAttribute('aria-label'));
  });
  if (t(b.tools) && !hasName('Tool proficiencies', b.tools)) appendText('Tool proficiencies', t(b.tools));
  if (b.originFeat && !hasName('Feats', b.originFeat.name)) addFeat(b.originFeat);
  update();
  if (b.abilityScores?.length === 3) openBgAbilityPop(b.abilityScores);
}

// Background ability scores (2024): +2 and +1 to two of its three abilities, or +1 to all three.
// The chosen bonus is added straight to the score fields and kept in bgBonus ({ wis: 2, dex: 1 }, saved with
// the character) so picking a background again takes the old bonus back off first.
let bgBonus = {};
function openBgAbilityPop(abs) {
  const sel = {}, rows = abs.map((a, k) => {
    const i = ABBR.indexOf(a), s = mk('select');
    for (const v of [0, 1, 2]) s.append(mk('option', { value: v, textContent: v ? `+${v}` : '—' }));
    s.value = k === 0 ? 2 : k === 1 ? 1 : 0;
    s.addEventListener('change', check);
    sel[a] = s;
    return mk('label', { className: 'bga' }, mk('span', { textContent: tx(ABIL_ZH[i], ABILITIES[i]) }),
      mk('small', { textContent: rawOf(field(`${ABILITIES[i]} score`)) || '—' }), s);
  });
  const ok = popButton(tx('加上', 'Add'), apply, { danger: true });
  const row = mk('div', { className: 'yn' }, popButton(tx('跳过', 'Skip'), () => {}), ok);
  const note = mk('p', { className: 'q', textContent: tx('背景属性加值：一项 +2 一项 +1，或三项各 +1。会加到现有属性值上。',
    'Background ability scores: +2 and +1, or +1 to all three. Added to the current scores.')
    + (Object.keys(bgBonus).length ? tx('（先移除上次的加值）', ' (the previous bonus is taken off first)') : '') });
  function check() {
    const v = abs.map(a => +sel[a].value).sort().join('');
    ok.disabled = v !== '012' && v !== '111';
  }
  function apply() {
    const next = Object.fromEntries(abs.map(a => [a, +sel[a].value]).filter(([, v]) => v));
    const skipped = [];
    for (const a of new Set([...Object.keys(bgBonus), ...Object.keys(next)])) {
      const el = field(`${ABILITIES[ABBR.indexOf(a)]} score`), raw = rawOf(el).trim(), d = (next[a] || 0) - (bgBonus[a] || 0);
      if (!d) continue;
      if (/^\d+$/.test(raw)) setRaw(el, String(+raw + d)); else skipped.push(tx(ABIL_ZH[ABBR.indexOf(a)], ABILITIES[ABBR.indexOf(a)]));
    }
    bgBonus = next;
    update();
    if (skipped.length) R20U.toast(tx(`这些属性值不是数字，请手动加：${skipped.join('、')}`, `Not a plain number, add by hand: ${skipped.join(', ')}`));
  }
  check();
  showPop(field('Background'), note, ...rows, row).classList.add('bg-pop');
}

function openBackgroundPicker() {
  const items = DATA.backgrounds.map(b => {
    const ref = b.feat;
    const feat = ref && (FEATS.find(f => f.id === (ref.variantId || ref.id)) || FEATS.find(f => f.id === ref.id));
    return { ...b, kind: 'background', originFeat: feat, featStatus: feat && hasName('Feats', feat.name) ? 'has' : 'add' };
  }).filter(b => b.originFeat).sort(byName);
  if (!items.length) return noData();
  const view = R20U.traitView;
  R20U.openPicker({
    ...pickerBase(),
    module: 'traits',
    css: view.CSS,
    title: { zh: '选择背景', en: 'Pick a background' },
    items,
    text: view.TEXT,
    renderRow: view.renderRow,
    // Sheet: show the whole background (ability scores, skills, tools, equipment), then its feat.
    renderDetails: (b, { lang }) => ({
      rows: [[view.TEXT[lang].feat, b.originFeat.name[lang]]],
      body: [para('desc', b.description[lang]), para('desc higher', R20U.traitDescription(b.originFeat, lang))],
      source: `PHB 2024 p.${b.page}${b.srd52 ? ' · SRD 5.2' : ''}`,
    }),
    currentName: nameIn(field('Background').value, items),
    onPick: applyBackground,
  });
}

// ----- species (race) -----
function applySpecies(entry, traits) {
  document.querySelectorAll('[aria-label="Race"]').forEach(el => (el.value = named(entry.name)));
  const sizes = R20U.traitView.TEXT[prefs.lang].sizes;
  if (entry.size?.length) field('Size').value = entry.size.map(s => sizes[s] || s).join('/');
  if (entry.speed) field('Speed').value = `${entry.speed}ft`;
  traits.forEach(tr => appendText('Race features', `【${named(tr.name)}】\n${R20U.traitDescription(tr, prefs.lang)}`));
}

function openSpeciesPicker() {
  const species = R20U.speciesEntries([...DATA.species].sort(byName));
  if (!species.length) return noData();
  R20U.openSpeciesPanel({
    module: 'traits',
    entries: species,
    lang: prefs.lang,
    showAltName: prefs.showAlt,
    statusOf: tr => (hasName('Race features', tr.name) ? 'has' : 'add'),
    onAdd: (traits, lang, entry) => applySpecies(entry, traits),
  });
}

// ----- 📖 button inside the field, shown while it has focus; the field stays free to type in -----
function addPickButton(input, open, title) {
  const wrap = Object.assign(document.createElement('span'), { className: 'pkw' });
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'pk', textContent: '📖', title });
  b.setAttribute('aria-label', title);
  b.addEventListener('mousedown', e => e.preventDefault()); // keep focus in the field so the button stays visible
  b.addEventListener('click', () => open(input));
  input.replaceWith(wrap);
  wrap.append(input, b);
}
addPickButton(field('Class'), openClassPicker, '选择职业 Pick a class');
document.querySelectorAll('[aria-label="Race"]').forEach(el => addPickButton(el, openSpeciesPicker, '选择种族 Pick a race'));
addPickButton(field('Background'), openBackgroundPicker, '选择背景 Pick a background');

// List-view spell details: wrap and grow with the text.
const autoGrow = el => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
document.addEventListener('input', e => { if (e.target.matches('.sp .note')) autoGrow(e.target); });
document.querySelector('[data-pick="feat"]').addEventListener('click', openFeatPicker);
