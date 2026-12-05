// Saved characters in this browser (IndexedDB), with autosave and a character list.
// Record: { id, name, updatedAt, data } where data is getCharacter() from character.js.
// The open character's id is remembered in localStorage ('sheet.current').
// Data stays on this device/browser only; Export JSON is the backup and the way to move it.

const DB_NAME = 'dnd-sheet', STORE = 'characters';
let db = null, currentId = null, lastSaved = '';

const req = r => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
const os = mode => db.transaction(STORE, mode).objectStore(STORE);
const openDb = () => {
  const r = indexedDB.open(DB_NAME, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
  return req(r);
};
const allChars = async () => (await req(os('readonly').getAll())).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
const charName = data => data.fields['Character name']?.trim() || tx('未命名角色', 'Unnamed character');
// Compare sheets without the timestamp.
const snapshot = ({ savedAt, ...rest }) => JSON.stringify(rest);

async function saveCurrent() {
  if (!db || !currentId) return;
  const data = getCharacter(), snap = snapshot(data);
  if (snap === lastSaved) return;
  lastSaved = snap;
  await req(os('readwrite').put({ id: currentId, name: charName(data), updatedAt: data.savedAt, data }));
  renderList();
}

let saveTimer = 0;
const scheduleSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveCurrent, 400); };

function openChar(rec) {
  currentId = rec.id;
  try { localStorage.setItem('sheet.current', rec.id); } catch { /* ignore */ }
  setCharacter(rec.data);
  lastSaved = snapshot(rec.data);
  renderList();
}

// Saves what is on the sheet now as a new character and switches to it.
async function saveAsNewCharacter() {
  if (!db) return;
  currentId = crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2); // randomUUID needs https or localhost (LAN http lacks it)
  try { localStorage.setItem('sheet.current', currentId); } catch { /* ignore */ }
  lastSaved = '';
  await saveCurrent();
}

const listSelect = document.getElementById('char-list');
async function renderList() {
  const chars = await allChars();
  listSelect.replaceChildren(...chars.map(c => new Option(c.name, c.id, false, c.id === currentId)));
}

listSelect.addEventListener('change', async () => {
  await saveCurrent();
  const rec = await req(os('readonly').get(listSelect.value));
  if (rec) openChar(rec);
});
document.getElementById('char-new').addEventListener('click', async () => {
  await saveCurrent();
  setCharacter({ app: CHAR_APP, version: CHAR_VERSION, fields: {} });
  await saveAsNewCharacter();
});
document.getElementById('char-dup').addEventListener('click', async () => {
  await saveCurrent();
  await saveAsNewCharacter();
  R20U.toast(tx('已复制角色', 'Character duplicated'));
});
document.getElementById('char-del').addEventListener('click', async () => {
  const name = charName(getCharacter());
  if (!confirm(tx(`永久删除「${name}」？此操作无法撤销（可先导出 JSON 备份）。`,
    `Permanently delete "${name}"? This can't be undone (export JSON first to keep a backup).`))) return;
  await req(os('readwrite').delete(currentId));
  const [next] = await allChars();
  if (next) openChar(next);
  else { setCharacter({ app: CHAR_APP, version: CHAR_VERSION, fields: {} }); await saveAsNewCharacter(); }
});

// Any edit (typing, toggles, picker fills via clicks) schedules a save; leaving the page saves now.
['input', 'click', 'keyup'].forEach(type => document.addEventListener(type, scheduleSave));
addEventListener('pagehide', saveCurrent);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveCurrent(); });

(async () => {
  try {
    db = await openDb();
  } catch {
    R20U.toast(tx('浏览器存储不可用：不会自动保存，请用导出 JSON', 'Browser storage unavailable: no autosave, use Export JSON'));
    document.querySelector('.char-row').hidden = true;
    return;
  }
  navigator.storage?.persist?.(); // ask the browser not to clear this site's data
  let id = null;
  try { id = localStorage.getItem('sheet.current'); } catch { /* ignore */ }
  const rec = (id && await req(os('readonly').get(id))) || (await allChars())[0];
  if (rec) openChar(rec);
  else await saveAsNewCharacter();
})();
