// Auto-fill derived numbers using D&D 2024 (XPHB) rules:
// ability modifiers, saving throws, skills, passive perception, initiative,
// proficiency bonus (from Level) and spellcasting stats.
// Pickers (class, race, background, feat, spell) use the Roll20 Utils extension picker (vendor/)
// with data from classes.js and data.js (built by tools/build-data.js).
// Derived fields stay editable; they are recalculated when a source field changes.

const field = label => document.querySelector(`[aria-label="${label}"]`);
const ABILITIES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];
// Accepts English short/long names and Chinese names in "Spellcasting ability".
const ABILITY_ALIAS = { str: 0, dex: 1, con: 2, int: 3, wis: 4, cha: 5, 力量: 0, 敏捷: 1, 体质: 2, 智力: 3, 感知: 4, 魅力: 5 };
const SOURCES = [...ABILITIES.map(a => `${a} score`), 'Level', 'Proficiency bonus', 'Spellcasting ability'];

const toNum = v => { const m = String(v).match(/[+-]?\d+/); return m ? +m[0] : null; };
const signed = n => (n >= 0 ? '+' : '') + n;
const abilityMod = score => Math.floor((score - 10) / 2);
const profBonus = level => 2 + Math.floor((level - 1) / 4);

console.assert(abilityMod(8) === -1 && abilityMod(10) === 0 && abilityMod(17) === 3 && abilityMod(20) === 5, 'abilityMod');
console.assert(profBonus(1) === 2 && profBonus(4) === 2 && profBonus(5) === 3 && profBonus(17) === 6, 'profBonus');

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

function update() {
  const level = toNum(field('Level').value);
  if (level >= 1 && level <= 20) field('Proficiency bonus').value = signed(profBonus(level));
  const pb = toNum(field('Proficiency bonus').value) ?? 2;

  const mods = ABILITIES.map(ab => {
    const score = toNum(field(`${ab} score`).value);
    if (score === null) return null; // leave this ability's fields alone until a score is typed
    const mod = abilityMod(score);
    field(`${ab} modifier`).value = signed(mod);
    field(`${ab} score`).closest('.ab').querySelectorAll('.line').forEach(line => {
      const total = mod + (+line.querySelector('.pf').dataset.p) * pb;
      line.querySelector('input').value = signed(total);
      if (line.querySelector('input').getAttribute('aria-label') === 'Perception') {
        field('Passive perception').value = 10 + total;
      }
    });
    return mod;
  });

  if (mods[1] !== null) field('Initiative').value = signed(mods[1]);

  const sa = field('Spellcasting ability').value.trim().toLowerCase();
  const idx = ABILITY_ALIAS[sa.slice(0, 3)] ?? ABILITY_ALIAS[sa.slice(0, 2)];
  if (idx !== undefined && mods[idx] !== null) {
    field('Spell ability modifier').value = signed(mods[idx]);
    field('Spell saving throw DC').value = 8 + mods[idx] + pb;
    field('Spell attack roll bonus').value = signed(mods[idx] + pb);
  }
}

document.addEventListener('input', e => {
  if (SOURCES.includes(e.target.getAttribute('aria-label'))) update();
});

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
  if (!c.sa) ['Spell ability modifier', 'Spell saving throw DC', 'Spell attack roll bonus'].forEach(l => (field(l).value = ''));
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

// ----- spells -----
const SPELL_NAME = /^Spell (card|list) (\d+) name$/;

// Key points for the list view's one-line details, from the spell's data fields:
// attack / save (with the sheet's current bonus and DC), damage, healing (+ spellcasting modifier
// where the spell adds it), upcast dice and cantrip scaling, plus the full effect text when the
// spell has no damage or healing.
function spellSummary(s) {
  const plusMod = s.addSpellMod ? tx(' + 施法调整值', ' + spell mod') : '';
  const atk = field('Spell attack roll bonus').value.trim(), dc = field('Spell saving throw DC').value.trim();
  const parts = [], note = window.SPELL_NOTES?.[s.id];
  if (s.attack === 'Ranged' || s.attack === 'Melee') {
    parts.push(tx(s.attack === 'Ranged' ? '远程法术攻击' : '近战法术攻击', `${s.attack} spell attack`) + (atk ? ` ${atk}` : ''));
  }
  if (s.save) {
    const ab = t(R20U.ABILITY_NAMES[s.save]) || s.save, ok = t(s.saveSuccess);
    parts.push(tx(`${ab}豁免${dc ? ` DC${dc}` : ''}${ok ? `（成功：${ok}）` : ''}`, `${ab} save${dc ? ` DC ${dc}` : ''}${ok ? ` (success: ${ok})` : ''}`));
  }
  if (s.damage) parts.push(`${s.damage}${plusMod} ${t(s.damageType)}`.trim());
  if (s.damage2) parts.push(`${s.damage2} ${t(s.damageType2)}`.trim());
  if (s.healing) parts.push(tx(`治疗 ${s.healing}${plusMod}`, `Heals ${s.healing}${plusMod}`));
  else if (s.addSpellMod && !s.damage && !note) parts.push(tx('加施法调整值', 'adds spell mod'));
  if (s.upcast) parts.push(tx(`升环 +${s.upcast.count}${s.upcast.die}/环`, `Upcast +${s.upcast.count}${s.upcast.die}/slot`));
  if (s.cantripProgression === 'Cantrip Dice') parts.push(tx('5/11/17 级伤害骰增加', 'more dice at Lv5/11/17'));
  if (s.cantripProgression === 'Cantrip Beam') parts.push(tx('5/11/17 级光束增加', 'more beams at Lv5/11/17'));
  // Effect-only spells (no damage or healing): add the one-line note (spell-notes.js), else the first sentence.
  if (!s.damage && !s.healing) parts.push(note ? tx(note.zh, note.en) : t(s.description).split(/(?<=[。.])\s*|\n/)[0]);
  return parts.join(' · ');
}

function fillSpell(kind, n, s) {
  const f = k => field(`Spell ${kind} ${n} ${k}`);
  const dur = (s.concentration ? R20U.spellView.TEXT[prefs.lang].concPrefix : '') + t(s.duration);
  const desc = [t(s.materials) && `${tx('材料：', 'Material: ')}${t(s.materials)}`, t(s.description), t(s.higherLevels)].filter(Boolean).join('\n');
  f('level').value = s.level;
  f('name').value = f('name').title = named(s.name);
  f('casting time').value = t(s.castingTime).split(/[，,]/)[0];
  f('range').value = t(s.range);
  f('components').value = ['v', 's', 'm'].filter(c => s.components[c]).map(c => c.toUpperCase()).join(', ');
  if (kind === 'card') f('description').value = `${dur}\n${desc}`;
  else { f('remark').value = dur; f('details').value = spellSummary(s); autoGrow(f('details')); }
}

function openSpellPicker(input) {
  const [, kind, n] = input.getAttribute('aria-label').match(SPELL_NAME);
  // A level already typed on the card/row narrows the list, like the extension's per-level sections.
  const lv = toNum(field(`Spell ${kind} ${n} level`).value);
  const items = DATA.spells.filter(s => lv === null || s.level === lv).sort((a, b) => a.level - b.level || byName(a, b));
  if (!items.length) return noData();
  const others = [...document.querySelectorAll(`[aria-label^="Spell ${kind} "][aria-label$=" name"]`)]
    .filter(el => el !== input).map(el => nameIn(el.value, items)).filter(Boolean);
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
    currentName: nameIn(input.value, items),
    chosenNames: others,
    onPick: s => fillSpell(kind, n, s),
  });
}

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
document.querySelectorAll('[aria-label$=" name"]').forEach(el => {
  if (SPELL_NAME.test(el.getAttribute('aria-label'))) addPickButton(el, openSpellPicker, '选择法术 Pick a spell');
});

// List-view spell details: wrap and grow with the text.
const autoGrow = el => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
document.addEventListener('input', e => { if (e.target.matches('.sp .note')) autoGrow(e.target); });
document.querySelector('[data-pick="feat"]').addEventListener('click', openFeatPicker);
