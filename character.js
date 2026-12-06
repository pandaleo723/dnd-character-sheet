// Character state: the whole sheet as one JSON object, for export/import (and later saving/sharing).
// Shape (version 2): { app: 'dnd-sheet', version: 2, savedAt, fields: { "<aria-label>": value },
//   bonuses: { "Nature": [{ n: 'Magician', op: '+'|'='|'>='|'<=', v: '{max(1, wis_mod)}' }] } (save/skill bonus rows, vars.js; optional),
//   features: ['jack of all trades|bard|xphb', ...] (active feature ids, features.js; optional),
//   layout: 'classic' | 'alt', view: 'list' | 'cards', extraPages, spells: { list: [...], cards: [...] },
//   image: 'data:image/webp;base64,...' (character design picture on page 2; optional) }
// - Text fields store their raw text (formulas like "DC {spell_save_dc}" stay as typed), checkboxes store booleans.
// - Computed fields (proficiency bonus, modifiers, spell stats) are left out while on auto.
// - Labels used twice (e.g. "Race" on pages 1 and 2) get "#2" on the second one.
// - Save/skill proficiency toggles store 0/1/2 under "<name> proficiency".
// - Spells: see spells.js. Version 1 files (one field per spell row/card) are converted on load.
// Uses field(), setProf(), update() from app.js, rawOf()/setRaw()/VAR_OF/VARS from vars.js, getSpellState()/setSpellState() from spells.js.

const CHAR_APP = 'dnd-sheet';
const CHAR_VERSION = 2;

// [key, element] for every sheet field outside the spell areas, in page order.
function sheetFields() {
  const seen = {};
  return [...document.querySelectorAll('.page input, .page textarea')].filter(el => !el.closest('.spells')).map(el => {
    const label = el.getAttribute('aria-label');
    seen[label] = (seen[label] || 0) + 1;
    return [seen[label] > 1 ? `${label}#${seen[label]}` : label, el];
  });
}
const profButtons = () => [...document.querySelectorAll('.page .pf')].map(btn => {
  const name = btn.parentElement.querySelector('input').getAttribute('aria-label');
  return [`${name} proficiency`, btn, name];
});
const isComputed = el => !!VARS[VAR_OF.get(el)]?.auto;

function getCharacter() {
  const fields = {};
  for (const [key, el] of sheetFields()) {
    if (el.type === 'checkbox') { if (el.checked) fields[key] = true; }
    else if (!isAuto(el) && rawOf(el) !== '') fields[key] = rawOf(el);
  }
  for (const [key, btn] of profButtons()) if (btn.dataset.p !== '0') fields[key] = +btn.dataset.p;
  return { app: CHAR_APP, version: CHAR_VERSION, savedAt: new Date().toISOString(), fields, bonuses: getBonuses(), features: getFeatures(), ...getSpellState(), ...(artImage && { image: artImage }) };
}

// Version 1 kept each spell row/card as separate fields: "Spell list 3 name", "Spell card 2 description", ...
function spellsFromV1(f) {
  const read = (kind, map) => Array.from({ length: 40 }, (_, j) => {
    const sp = { f: {} }, get = k => f[`Spell ${kind} ${j + 1} ${k}`];
    for (const [from, to] of map) if (typeof get(from) === 'string' && get(from)) sp.f[to] = get(from);
    if (get('marker') === true) sp.m = true;
    const d = sp.f.desc; // card text: first line was the duration (now the remark)
    if (d !== undefined) { delete sp.f.desc; const nl = d.indexOf('\n'); if (nl < 0) sp.f.details = d; else { sp.f.remark = d.slice(0, nl); sp.f.details = d.slice(nl + 1); } }
    return sp;
  });
  const common = [['level', 'level'], ['name', 'name'], ['casting time', 'time'], ['range', 'range'], ['components', 'comp']];
  const list = read('list', [...common, ['remark', 'remark'], ['details', 'details']]);
  const cards = read('card', [...common, ['description', 'desc']]);
  const used = sp => sp.m || Object.keys(sp.f).length;
  return { layout: 'alt', view: cards.some(used) || !list.some(used) ? 'cards' : 'list', spells: { list, cards } };
}

// Replaces the whole sheet with the character. Returns the number of keys the sheet doesn't know.
function setCharacter(data) {
  if (!data || data.app !== CHAR_APP || typeof data.fields !== 'object' || data.fields === null) {
    throw new Error('Not a character sheet file');
  }
  if (!(data.version <= CHAR_VERSION)) throw new Error(`File is from a newer sheet (version ${data.version})`);
  const f = data.fields, used = new Set(), v1 = data.version < 2;
  for (const [key, el] of sheetFields()) {
    const v = f[key];
    if (el.type === 'checkbox') el.checked = v === true;
    // version 1 stored computed numbers; let them compute again
    else setRaw(el, v1 && isComputed(el) ? '' : typeof v === 'string' || typeof v === 'number' ? String(v) : '');
    if (key in f) used.add(key);
  }
  for (const [key, btn, name] of profButtons()) {
    const p = [0, 1, 2].includes(f[key]) ? f[key] : 0;
    setProf(btn, p, name);
    if (key in f) used.add(key);
  }
  if (v1) Object.keys(f).filter(k => /^Spell (list|card) \d+ /.test(k)).forEach(k => used.add(k));
  setSpellState(v1 ? spellsFromV1(f) : data);
  // Early saves kept one bonus formula per save/skill as a field ("Nature bonus"): becomes one "+" row.
  const oldBonuses = {};
  for (const name of LINE_NAMES) {
    const v = f[`${name} bonus`];
    if (typeof v === 'string' && v.trim()) oldBonuses[name] = [{ n: '', op: '+', v }];
    if (`${name} bonus` in f) used.add(`${name} bonus`);
  }
  setBonuses({ ...oldBonuses, ...data.bonuses });
  setFeatures(data.features);
  setArt(typeof data.image === 'string' && data.image.startsWith('data:image/') ? data.image : '');
  update();
  return Object.keys(f).filter(k => !used.has(k)).length;
}

function exportCharacter() {
  const data = getCharacter();
  const name = (data.fields['Character name'] || 'character').replace(/[\/:*?"<>|]+/g, '_').trim();
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: `${name}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importCharacter(file) {
  try {
    const data = JSON.parse(await file.text());
    await saveCurrent(); // keep the open character (store.js), then add the import as a new one
    const unknown = setCharacter(data);
    await saveAsNewCharacter();
    R20U.toast(tx(`已导入 ${file.name}`, `Imported ${file.name}`) + (unknown ? tx(`（${unknown} 个字段未识别）`, ` (${unknown} unknown fields skipped)`) : ''));
  } catch (err) {
    R20U.toast(tx(`导入失败：${err.message}`, `Import failed: ${err.message}`));
  }
}

// Character design picture: click the box to pick one (or replace / remove it). Stored inside the character
// as a data URL, shrunk to at most ART_MAX px on the long side so saves and exports stay small.
const ART_MAX = 1600;
const artBox = document.querySelector('.art'), artImg = artBox.querySelector('img'), artInput = document.getElementById('art-file');
let artImage = '';
function setArt(url) {
  artImage = url;
  artImg.hidden = !url;
  if (url) artImg.src = url; else artImg.removeAttribute('src');
  artBox.classList.toggle('has-img', !!url);
}
artBox.addEventListener('click', () => {
  if (!artImage) return artInput.click();
  menuPop(artBox, [[tx('🖼 更换图片…', '🖼 Replace picture…'), () => artInput.click()],
    [tx('🗑 移除图片', '🗑 Remove picture'), () => { setArt(''); scheduleSave(); }, { danger: true }]]);
});
artInput.addEventListener('change', async () => {
  const file = artInput.files[0];
  artInput.value = '';
  if (!file) return;
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, ART_MAX / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    setArt(c.toDataURL('image/webp', 0.9)); // webp keeps transparency and is far smaller than png
    scheduleSave();
  } catch {
    R20U.toast(tx('无法读取这张图片', 'Could not read that picture'));
  }
});

const importInput = document.getElementById('import-file');
document.getElementById('export-btn').addEventListener('click', exportCharacter);
document.getElementById('import-btn').addEventListener('click', () => importInput.click());
importInput.addEventListener('change', () => {
  if (importInput.files[0]) importCharacter(importInput.files[0]);
  importInput.value = ''; // allow importing the same file again
});
