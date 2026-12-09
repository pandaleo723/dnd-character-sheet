// Character state: the whole sheet as one JSON object, for export/import (and later saving/sharing).
// Shape (version 3): { app: 'dnd-sheet', version: 3, savedAt, fields: { "<aria-label>": value },
//   bonuses: { "Nature": [{ n: 'Magician', op: '+'|'='|'>='|'<=', v: '{max(1, wis_mod)}' }] } (save/skill bonus rows, vars.js; optional),
//   features: ['jack of all trades|bard|xphb', ...] (active feature ids, features.js; optional),
//   layout: 'classic' | 'alt', view: 'list' | 'cards', extraPages, spells: { list: [...], cards: [...] },
//   bgBonus: { wis: 2, dex: 1 } (background ability bonus, shown on top of the typed scores, app.js; optional),
//   image: 'data:image/webp;base64,...' (character design picture on page 2; optional),
//   imageView: { z, x, y } (its zoom and offset in % of the box, set with "Adjust"; optional) }
// - Text fields store their raw text (formulas like "DC {spell_save_dc}" stay as typed), checkboxes store booleans.
// - Computed fields (proficiency bonus, modifiers, spell stats) are left out while on auto.
// - Labels used twice (e.g. "Race" on pages 1 and 2) get "#2" on the second one.
// - Save/skill proficiency toggles store 0/1/2 under "<name> proficiency".
// - Spells: see spells.js. Version 1 files (one field per spell row/card) are converted on load.
// - Version 3: Initiative and Passive perception became formulas; older files stored computed numbers there.
// - Name, player and race are shared by pages 1 and 2 (SHARED_LABELS, app.js): the first filled one wins on load.
// Uses field(), setProf(), update() from app.js, rawOf()/setRaw()/VAR_OF/VARS from vars.js, getSpellState()/setSpellState() from spells.js.

const CHAR_APP = 'dnd-sheet';
const CHAR_VERSION = 3;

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
  return { app: CHAR_APP, version: CHAR_VERSION, savedAt: new Date().toISOString(), fields, bonuses: getBonuses(), features: getFeatures(), ...getSpellState(), ...(Object.keys(bgBonus).length && { bgBonus }), ...(artImage && { image: artImage }), ...(artImage && (artView.z !== 1 || artView.x || artView.y) ? { imageView: artView } : {}) };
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
    // older versions stored computed numbers; let them compute again
    const stale = v1 || (data.version < 3 && (key === 'Initiative' || key === 'Passive perception'));
    if (el.type === 'checkbox') el.checked = v === true;
    else setRaw(el, stale && isComputed(el) ? '' : typeof v === 'string' || typeof v === 'number' ? String(v) : '');
    if (key in f) used.add(key);
  }
  for (const label of SHARED_LABELS) {
    const els = [...document.querySelectorAll(`.page [aria-label="${label}"]`)], raw = els.map(rawOf).find(Boolean) ?? '';
    els.forEach(el => setRaw(el, raw));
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
  bgBonus = Object.fromEntries(Object.entries(data.bgBonus ?? {}).filter(([a, v]) => ABBR.includes(a) && Number.isInteger(v) && v && Math.abs(v) <= 20));
  const v = data.imageView, num = n => typeof n === 'number' && isFinite(n);
  setArt(typeof data.image === 'string' && data.image.startsWith('data:image/') ? data.image : '',
    v && num(v.z) && num(v.x) && num(v.y) ? { z: Math.min(Math.max(v.z, 1), ART_ZOOM), x: v.x, y: v.y } : undefined);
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
const ART_ZOOM = 4; // max zoom in Adjust
let artImage = '', artView = { z: 1, x: 0, y: 0 };
// The picture is fitted whole into the box (no crop), then moved/zoomed by artView; the box crops what spills out.
const showView = img => { img.style.transform = `translate(${artView.x}%, ${artView.y}%) scale(${artView.z})`; };
function setArt(url, view = { z: 1, x: 0, y: 0 }) {
  artImage = url;
  artView = view;
  showView(artImg);
  artImg.hidden = !url;
  if (url) artImg.src = url; else artImg.removeAttribute('src');
  artBox.classList.toggle('has-img', !!url);
}
artBox.addEventListener('click', () => {
  if (!artImage) return artInput.click();
  menuPop(artBox, [[tx('🔍 调整位置和缩放', '🔍 Adjust position and zoom'), openArtAdjust],
    [tx('🖼 更换图片…', '🖼 Replace picture…'), () => artInput.click()],
    [tx('🗑 移除图片', '🗑 Remove picture'), () => { setArt(''); scheduleSave(); }, { danger: true }]]);
});
// Adjust popup: a copy of the box (same shape) to drag the picture in; slider or mouse wheel zooms.
function openArtAdjust() {
  const w = 200, h = Math.round(w * artBox.clientHeight / artBox.clientWidth);
  const img = Object.assign(document.createElement('img'), { src: artImage, alt: '', draggable: false });
  const frame = Object.assign(document.createElement('div'), { className: 'art-frame' });
  frame.style.cssText = `width:${w}px;height:${h}px`;
  frame.append(img);
  const zoom = Object.assign(document.createElement('input'), { type: 'range', min: 1, max: ART_ZOOM, step: 0.05, value: artView.z });
  zoom.setAttribute('aria-label', tx('缩放', 'Zoom'));
  // Share of the box the fitted picture covers on each axis (one of them is 1).
  const ar = artImg.naturalWidth / artImg.naturalHeight / (artBox.clientWidth / artBox.clientHeight);
  const fw = Math.min(1, ar), fh = Math.min(1, 1 / ar);
  // Offset limit: a picture larger than the box keeps covering it, a smaller one stays inside. Snaps to centre.
  const clamp = (v, f) => { const lim = Math.abs(artView.z * f - 1) / 2 * 100, c = Math.min(Math.max(v, -lim), lim); return Math.abs(c) < 2 ? 0 : c; };
  const apply = () => {
    artView.x = clamp(artView.x, fw); artView.y = clamp(artView.y, fh);
    showView(img); showView(artImg); scheduleSave();
  };
  zoom.addEventListener('input', () => { artView.z = +zoom.value; apply(); });
  frame.addEventListener('wheel', e => {
    e.preventDefault();
    artView.z = Math.min(Math.max(artView.z * (e.deltaY < 0 ? 1.1 : 1 / 1.1), 1), ART_ZOOM);
    zoom.value = artView.z; apply();
  }, { passive: false });
  frame.addEventListener('pointerdown', e => {
    frame.setPointerCapture(e.pointerId);
    const px = e.clientX, py = e.clientY, x0 = artView.x, y0 = artView.y; // from the drag start, so snapping can't trap small moves
    const move = m => { artView.x = x0 + (m.clientX - px) / w * 100; artView.y = y0 + (m.clientY - py) / h * 100; apply(); };
    frame.addEventListener('pointermove', move);
    frame.addEventListener('pointerup', () => frame.removeEventListener('pointermove', move), { once: true });
  });
  const reset = Object.assign(document.createElement('button'), { type: 'button', textContent: tx('重置', 'Reset') }); // keeps the popup open
  reset.addEventListener('click', () => { artView = { z: 1, x: 0, y: 0 }; zoom.value = 1; apply(); });
  const row = Object.assign(document.createElement('div'), { className: 'yn' });
  row.append(reset, popButton(tx('完成', 'Done'), () => {}));
  showView(img);
  const pop = showPop(artBox, frame, zoom, row), r = artBox.getBoundingClientRect();
  pop.classList.add('art-pop');
  // beside the box, so the sheet shows the result while adjusting
  pop.style.left = `${Math.min(r.right + 8, innerWidth - pop.offsetWidth - 8)}px`;
  pop.style.top = `${Math.max(8, Math.min(r.top, innerHeight - pop.offsetHeight - 8))}px`;
  zoom.focus({ preventScroll: true });
}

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
