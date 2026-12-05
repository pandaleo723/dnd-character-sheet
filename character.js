// Character state: the whole sheet as one JSON object, for export/import (and later saving/sharing).
// Shape: { app: 'dnd-sheet', version: 1, savedAt, fields: { "<aria-label>": value } }
// - Text fields store strings, checkboxes store booleans.
// - Labels used twice (e.g. "Race" on pages 1 and 2) get "#2" on the second one.
// - Save/skill proficiency toggles store 0/1/2 under "<name> proficiency".
// Uses field(), setProf(), update() and autoGrow() from app.js.

const CHAR_APP = 'dnd-sheet';
const CHAR_VERSION = 1;

// [key, element] for every sheet field, in page order.
function sheetFields() {
  const seen = {};
  return [...document.querySelectorAll('.page input, .page textarea')].map(el => {
    const label = el.getAttribute('aria-label');
    seen[label] = (seen[label] || 0) + 1;
    return [seen[label] > 1 ? `${label}#${seen[label]}` : label, el];
  });
}
const profButtons = () => [...document.querySelectorAll('.page .pf')].map(btn => {
  const name = btn.parentElement.querySelector('input').getAttribute('aria-label');
  return [`${name} proficiency`, btn, name];
});

function getCharacter() {
  const fields = {};
  for (const [key, el] of sheetFields()) {
    if (el.type === 'checkbox') { if (el.checked) fields[key] = true; }
    else if (el.value !== '') fields[key] = el.value;
  }
  for (const [key, btn] of profButtons()) if (btn.dataset.p !== '0') fields[key] = +btn.dataset.p;
  return { app: CHAR_APP, version: CHAR_VERSION, savedAt: new Date().toISOString(), fields };
}

// Replaces the whole sheet with the character. Returns the number of keys the sheet doesn't know.
function setCharacter(data) {
  if (!data || data.app !== CHAR_APP || typeof data.fields !== 'object' || data.fields === null) {
    throw new Error('Not a character sheet file');
  }
  if (!(data.version <= CHAR_VERSION)) throw new Error(`File is from a newer sheet (version ${data.version})`);
  const f = data.fields, used = new Set();
  for (const [key, el] of sheetFields()) {
    const v = f[key];
    if (el.type === 'checkbox') el.checked = v === true;
    else el.value = typeof v === 'string' || typeof v === 'number' ? String(v) : '';
    if (key in f) used.add(key);
  }
  for (const [key, btn, name] of profButtons()) {
    const p = [0, 1, 2].includes(f[key]) ? f[key] : 0;
    setProf(btn, p, name);
    if (key in f) used.add(key);
  }
  update();
  document.querySelectorAll('.sp .note').forEach(autoGrow);
  return Object.keys(f).filter(k => !used.has(k)).length;
}

function exportCharacter() {
  const data = getCharacter();
  const name = (data.fields['Character name'] || 'character').replace(/[\\/:*?"<>|]+/g, '_').trim();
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

const importInput = document.getElementById('import-file');
document.getElementById('export-btn').addEventListener('click', exportCharacter);
document.getElementById('import-btn').addEventListener('click', () => importInput.click());
importInput.addEventListener('change', () => {
  if (importInput.files[0]) importCharacter(importInput.files[0]);
  importInput.value = ''; // allow importing the same file again
});
