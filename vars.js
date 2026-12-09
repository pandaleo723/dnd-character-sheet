// Variables: "{expr}" in any sheet text field shows its value, e.g. "DC {spell_save_dc}" -> "DC 13",
// "{spell_mod + 2}" -> "5". Expressions allow numbers, variables, + - * / ( ) and floor/ceil/min/max.
// Computed fields (proficiency bonus, ability modifiers, spell stats) hold a formula by default ("auto");
// typing over one keeps the typed value until it is cleared or reset with ↺ in the Variables tab.
// A field's raw text is kept in dataset.raw while it holds "{...}": focus shows the raw text, leaving shows the result.
// A formula that refers back to itself (directly or through other variables) shows in red instead of looping.
// Uses field(), toNum(), signed(), ABILITIES, ABILITY_ALIAS, prefs and tx() from app.js.

const ABBR = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const ABIL_ZH = ['力量', '敏捷', '体质', '智力', '感知', '魅力'];

// Spellcasting ability field ("Wis", "感知 Wisdom", ...) -> ability index, or undefined.
const spellAbilityIndex = () => {
  const sa = field('Spellcasting ability').value.trim().toLowerCase();
  return ABILITY_ALIAS[sa.slice(0, 3)] ?? ABILITY_ALIAS[sa.slice(0, 2)];
};

// name -> { label: sheet field (aria-label), zh, auto: default formula (computed fields), signed: show +N }
const VARS = {
  level: { label: 'Level', zh: '等级' },
  prof_bonus: { label: 'Proficiency bonus', zh: '熟练加值', auto: () => '{min(6, max(2, 2 + floor((level - 1) / 4)))}', signed: true },
};
ABBR.forEach((a, i) => {
  VARS[`${a}_score`] = { label: `${ABILITIES[i]} score`, zh: `${ABIL_ZH[i]}值` };
  VARS[`${a}_mod`] = { label: `${ABILITIES[i]} modifier`, zh: `${ABIL_ZH[i]}调整值`, auto: () => `{floor((${a}_score - 10) / 2)}`, signed: true };
});
Object.assign(VARS, {
  spell_mod: { label: 'Spell ability modifier', zh: '施法属性调整值', signed: true,
    auto: () => { const i = spellAbilityIndex(); return i === undefined ? '' : `{${ABBR[i]}_mod}`; } },
  spell_save_dc: { label: 'Spell saving throw DC', zh: '法术豁免DC', auto: () => '{8 + spell_mod + prof_bonus}' },
  spell_attack: { label: 'Spell attack roll bonus', zh: '法术攻击加值', auto: () => '{spell_mod + prof_bonus}', signed: true },
});

// Save/skill totals (read-only, calculated by update()): "Nature" -> {nature}, "Wisdom saving throw" -> {wis_save}.
// Their bonuses are edited in the popup that opens when the number on the sheet is clicked.
const LINES = [...document.querySelectorAll('.page .sv .line, .page .sk .line')];
const lineName = line => line.querySelector('input').getAttribute('aria-label');
LINES.forEach(line => {
  const label = lineName(line), save = ABILITIES.findIndex(a => label === `${a} saving throw`);
  const name = save >= 0 ? `${ABBR[save]}_save` : label.toLowerCase().replace(/ /g, '_');
  VARS[name] = { label, readonly: true, signed: true, get zh() { return save >= 0 ? `${ABIL_ZH[save]}豁免` : SHEET_ZH[label] ?? label; } };
});
Object.assign(VARS, {
  initiative: { label: 'Initiative', zh: '先攻', auto: () => '{dex_mod}', signed: true },
  passive_perception: { label: 'Passive perception', zh: '被动察觉', auto: () => '{10 + perception}' },
});

const varEl = name => field(VARS[name].label);
const VAR_OF = new Map(Object.keys(VARS).map(n => [varEl(n), n]));
const isAuto = el => el.dataset.auto === '1';
const rawOf = el => (isAuto(el) ? VARS[VAR_OF.get(el)].auto() : el.dataset.raw ?? el.value);

// ---- expression evaluator (no eval: imported character files may contain any text) ----
const FN = { floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max };
function evalExpr(src, stack) {
  const toks = [], re = /\s*(?:(\d+(?:\.\d+)?)|([a-z_]\w*)|([-+*/(),]))/giy;
  for (let m; re.lastIndex < src.length && (m = re.exec(src));) toks.push(m[1] ?? m[2] ?? m[3]);
  if (src.slice(re.lastIndex).trim()) throw new Error(tx('公式无效', 'bad formula'));
  let i = 0;
  const bad = () => new Error(tx('公式无效', 'bad formula'));
  const both = (a, b, f) => (a === null || b === null ? null : f(a, b)); // empty variable -> empty result
  const expr = () => {
    let v = term();
    while (toks[i] === '+' || toks[i] === '-') { const op = toks[i++]; v = both(v, term(), op === '+' ? (a, b) => a + b : (a, b) => a - b); }
    return v;
  };
  const term = () => {
    let v = unary();
    while (toks[i] === '*' || toks[i] === '/') { const op = toks[i++]; v = both(v, unary(), op === '*' ? (a, b) => a * b : (a, b) => a / b); }
    return v;
  };
  const unary = () => {
    if (toks[i] === '-' || toks[i] === '+') { const op = toks[i++], v = unary(); return v === null ? null : op === '-' ? -v : v; }
    return atom();
  };
  const atom = () => {
    const tk = toks[i++];
    if (tk === '(') { const v = expr(); if (toks[i++] !== ')') throw bad(); return v; }
    if (/^\d/.test(tk ?? '')) return +tk;
    if (!/^[a-z_]/i.test(tk ?? '')) throw bad();
    if (FN[tk]) {
      if (toks[i++] !== '(') throw bad();
      const args = [expr()];
      while (toks[i] === ',') { i++; args.push(expr()); }
      if (toks[i++] !== ')') throw bad();
      return args.includes(null) ? null : FN[tk](...args);
    }
    return varValue(tk, stack);
  };
  const v = expr();
  if (i < toks.length) throw bad();
  return v;
}

function varValue(name, stack) {
  if (!VARS[name]) throw new Error(tx(`没有变量 ${name}`, `no variable ${name}`));
  if (stack.includes(name)) throw new Error(tx(`循环引用：${[...stack, name].join(' → ')}`, `loop: ${[...stack, name].join(' → ')}`));
  const r = renderField(varEl(name), stack);
  if (r.err) throw new Error(r.err);
  return toNum(r.text);
}

// Raw text -> { text, err }. A "{...}" that fails stays visible as typed.
// After a + or - ("1d8+{dex_mod}", "10 - {x}") the sign is merged: 1d8+2, 1d8-1, 10 - 2, 10 + 1.
function renderRaw(raw, stack = []) {
  let err = '', text = '', last = 0;
  for (const m of raw.matchAll(/\{([^{}]*)\}/g)) {
    text += raw.slice(last, m.index);
    last = m.index + m[0].length;
    let v;
    try { v = evalExpr(m[1], stack); } catch (x) { err ||= x.message; text += m[0]; continue; }
    if (v === null) continue;
    v = Math.round(v * 100) / 100;
    const op = text.match(/([+-])(\s*)$/);
    if (op) text = text.slice(0, op.index) + ((op[1] === '+') === (v >= 0) ? '+' : '-') + op[2] + Math.abs(v);
    else text += VARS[m[1].trim()]?.signed ? signed(v) : String(v); // "{spell_attack}" -> "+6", like the field shows it
  }
  return { text: text + raw.slice(last), err };
}

// Background ability bonus (bgBonus in app.js) on an ability score variable, e.g. wis_score -> 2.
const scoreBonus = name => (/^[a-z]{3}_score$/.test(name ?? '') && bgBonus[name.slice(0, 3)]) || 0;

function renderField(el, stack = []) {
  const name = VAR_OF.get(el);
  const r = renderRaw(rawOf(el), name ? [...stack, name] : stack);
  // Ability scores: the field keeps the typed base; the background bonus is added on top.
  if (scoreBonus(name) && /^-?\d+$/.test(r.text)) r.text = String(+r.text + scoreBonus(name));
  if (name && VARS[name].signed && /^-?\d+$/.test(r.text)) r.text = signed(+r.text);
  return r;
}

const showField = el => {
  if (el === document.activeElement) return;
  const { text, err } = renderField(el);
  el.value = text;
  el.classList.toggle('tpl-err', !!err);
  const bonus = scoreBonus(VAR_OF.get(el));
  el.classList.toggle('has-bonus', !!bonus);
  const badge = el.parentElement?.querySelector(':scope > .sbonus');
  if (badge) badge.textContent = bonus ? signed(bonus) : '';
  if (err) el.title = err;
  else if (el.dataset.err) el.removeAttribute('title');
  if (err) el.dataset.err = '1'; else delete el.dataset.err;
};

// Sets a field's raw text. Computed fields go back to auto when emptied or given their default formula.
function setRaw(el, raw) {
  const name = VAR_OF.get(el);
  if (name && VARS[name].auto) {
    if (raw.trim() === '' || raw === VARS[name].auto()) { el.dataset.auto = '1'; delete el.dataset.raw; }
    else { delete el.dataset.auto; el.dataset.raw = raw; }
  } else if (raw.includes('{') || /_score$/.test(name ?? '')) el.dataset.raw = raw; // scores re-render with their bonus
  else delete el.dataset.raw;
  if (el === document.activeElement) el.value = rawOf(el);
  else if (el.dataset.raw !== undefined || isAuto(el)) showField(el);
  else { el.value = raw; el.classList.remove('tpl-err'); }
}

// Re-shows every field that holds a formula (after any change it may depend on).
function refreshTemplates() {
  document.querySelectorAll('.page [data-raw], .page [data-auto="1"]').forEach(showField);
  refreshVarTable();
}

const isText = el => el?.matches?.('.page input:not([type=checkbox]), .page textarea');
document.addEventListener('focusin', e => { if (isText(e.target) && (e.target.dataset.raw !== undefined || isAuto(e.target))) e.target.value = rawOf(e.target); });
document.addEventListener('focusout', e => {
  if (!isText(e.target)) return;
  // Leaving the field: keep what was typed (or the formula shown), then show results everywhere.
  // Generated spell fields keep their text in the spell model (spells.js re-renders them).
  if (e.target.closest('.spells')) { if (e.target.dataset.raw !== undefined) showField(e.target); return; }
  setRaw(e.target, e.target.value);
  update();
});

// ---- Variables table (its own tab in the settings panel, stays open while the sheet is edited) ----
const varsPanel = document.getElementById('vo-vars');
let varTable = null;

// Copies text; navigator.clipboard needs https or localhost, so plain-http LAN falls back to execCommand.
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return; } catch { /* fall back */ }
  const ta = Object.assign(document.createElement('textarea'), { value: text });
  document.body.append(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
}

function buildVarTable() {
  const rows = Object.entries(VARS).map(([name, v]) => {
    const tr = document.createElement('tr');
    const code = Object.assign(document.createElement('code'), { textContent: `{${name}}`, title: tx('点击复制', 'Click to copy') });
    code.addEventListener('click', async () => {
      await copyText(code.textContent);
      R20U.toast(tx(`已复制 ${code.textContent}`, `Copied ${code.textContent}`));
    });
    const label = Object.assign(document.createElement('td'), { textContent: tx(v.zh, v.label) });
    const val = document.createElement('td');
    // Save/skill rows show their bonus rows instead of a formula; clicking opens the same editor as the sheet number.
    const line = v.readonly && LINES.find(l => lineName(l) === v.label);
    const input = line
      ? Object.assign(document.createElement('button'), { type: 'button', className: 'vt-bonus', title: tx('编辑加值', 'Edit bonuses') })
      : Object.assign(document.createElement('input'), { className: 'vt-raw' });
    input.setAttribute('aria-label', `${name} formula`);
    const reset = Object.assign(document.createElement('button'), { type: 'button', textContent: '↺', title: tx('恢复自动计算', 'Back to auto') });
    if (!v.auto) reset.hidden = true;
    if (line) input.addEventListener('click', () => openBonusPop(line, input));
    else input.addEventListener('change', () => { setRaw(varEl(name), input.value); update(); });
    reset.addEventListener('click', () => { setRaw(varEl(name), ''); update(); });
    const td = (...kids) => { const c = document.createElement('td'); c.append(...kids); return c; };
    tr.append(td(code), label, val, td(input), td(reset));
    return { tr, name, val, input, reset };
  });
  const table = document.createElement('table');
  table.className = 'vt';
  const head = document.createElement('tr');
  [tx('变量', 'Variable'), tx('名称', 'Field'), tx('数值', 'Value'), tx('公式 / 数值', 'Formula / value'), ''].forEach(h => head.append(Object.assign(document.createElement('th'), { textContent: h })));
  // Background ability bonus (app.js): a row after the ability scores, edited like the save/skill bonus rows.
  const bgBtn = Object.assign(document.createElement('button'), { type: 'button', className: 'vt-bonus', title: tx('编辑加值', 'Edit bonuses') });
  bgBtn.addEventListener('click', () => openBgEditPop(bgBtn));
  const bgTr = document.createElement('tr');
  bgTr.append(document.createElement('td'), Object.assign(document.createElement('td'), { textContent: tx('背景属性加值', 'Background ability bonus') }),
    document.createElement('td'), Object.assign(document.createElement('td'), { colSpan: 2 }));
  bgTr.lastChild.append(bgBtn);
  const lastAb = rows.findIndex(r => r.name === 'cha_mod');
  table.append(head, ...rows.slice(0, lastAb + 1).map(r => r.tr), bgTr, ...rows.slice(lastAb + 1).map(r => r.tr));
  const note = Object.assign(document.createElement('p'), { className: 'vt-note',
    textContent: tx('在任何文字栏输入 {变量} 会显示数值，例如 DC {spell_save_dc}。点击变量名可复制。红色 = 公式有误或循环引用。',
      'Type {variable} in any text field to show its value, e.g. DC {spell_save_dc}. Click a variable name to copy it. Red = bad formula or a loop.') });
  varTable = { rows, bgBtn };
  varsPanel.replaceChildren(note, table);
  refreshVarTable();
}
function refreshVarTable() {
  if (!varTable || varsPanel.hidden) return;
  varTable.bgBtn.textContent = bgSummary() || tx('+ 加值', '+ Add bonus');
  for (const r of varTable.rows) {
    const el = varEl(r.name), { text, err } = renderField(el);
    r.val.textContent = err ? '⚠' : text;
    r.tr.classList.toggle('err', !!err);
    r.tr.title = err;
    if (VARS[r.name].readonly) r.input.textContent = bonusSummary(LINES.find(l => lineName(l) === VARS[r.name].label)) || tx('+ 加值', '+ Add bonus');
    else if (r.input !== document.activeElement) r.input.value = rawOf(el);
    r.reset.disabled = isAuto(el);
  }
}

// Side tabs: settings / variables. Clicking a tab also opens a collapsed panel; the page and ▶ always open on Settings.
const voTabs = [...document.querySelectorAll('.vo-tab')];
function showTab(id) {
  for (const b of voTabs) {
    b.setAttribute('aria-pressed', b.dataset.tab === id);
    document.getElementById(b.dataset.tab).hidden = b.dataset.tab !== id;
  }
  if (id === 'vo-vars') buildVarTable();
  if (id === 'vo-feats') buildFeatList();
}
voTabs.forEach(b => b.addEventListener('click', () => { setPanel(true); showTab(b.dataset.tab); }));
voToggle.addEventListener('click', () => { if (voToggle.getAttribute('aria-expanded') === 'true') showTab('vo-body'); });
langSelect.addEventListener('change', () => { if (!varsPanel.hidden) buildVarTable(); });

// ---- Save/skill bonus rows ----
// Per save/skill, named rows: { "Nature": [{ n: 'Magician', op: '+', v: '{max(1, wis_mod)}' }, ...] } (saved in the character file).
// op: '+' adds, '=' replaces ability + proficiency (highest wins), '>=' total is at least, '<=' total is at most.
// Order: '=', then features (features.js) and '+', then '>=', then '<='.
const OPS = ['+', '=', '>=', '<='], OP_ICON = { '+': '+', '=': '=', '>=': '≥', '<=': '≤' };
const LINE_NAMES = new Set(LINES.map(lineName));
let bonuses = {};
const getBonuses = () => Object.fromEntries(Object.entries(bonuses)
  .map(([k, rows]) => [k, rows.filter(r => r.n.trim() || r.v.trim())]).filter(([, rows]) => rows.length));
function setBonuses(b) {
  bonuses = {};
  for (const [k, rows] of Object.entries(b && typeof b === 'object' ? b : {})) {
    if (!LINE_NAMES.has(k) || !Array.isArray(rows)) continue;
    bonuses[k] = rows.filter(r => r && typeof r === 'object').map(r => ({
      n: typeof r.n === 'string' ? r.n : '', op: OPS.includes(r.op) ? r.op : '+', v: typeof r.v === 'string' ? r.v : '' }));
  }
}

// Total of one save/skill line from its ability modifier and the proficiency bonus.
// Returns { total, parts: [[label, shown value]], err, has } ; has = any bonus row or feature applies.
function lineTotal(line, mod, pb) {
  const p = +line.querySelector('.pf').dataset.p, ab = ABILITIES.find(a => field(`${a} score`).closest('.ab').contains(line));
  let err = '';
  const rows = (bonuses[lineName(line)] ?? []).flatMap(r => {
    const x = renderRaw(r.v), val = toNum(x.text);
    if (x.err) err ||= x.err;
    return x.err || val === null ? [] : [{ ...r, label: r.n.trim() || tx('加值', 'Bonus'), val }];
  });
  const of = op => rows.filter(r => r.op === op);
  let total = mod + p * pb;
  let parts = [[tx(ABIL_ZH[ABILITIES.indexOf(ab)], ab.slice(0, 3)), signed(mod)]];
  if (p) parts.push([tx('熟练', 'Prof'), signed(p * pb)]);
  const set = of('=').sort((a, b) => b.val - a.val)[0];
  if (set) { total = set.val; parts = [[set.label, `=${set.val}`]]; }
  const fx = lineEffects(line);
  for (const e of fx) { total += e.value; parts.push([e.name, e.err ? '⚠' : signed(e.value)]); err ||= e.err; }
  for (const r of of('+')) { total += r.val; parts.push([r.label, signed(r.val)]); }
  for (const r of of('>=')) { total = Math.max(total, r.val); parts.push([r.label, `≥${r.val}`]); }
  for (const r of of('<=')) { total = Math.min(total, r.val); parts.push([r.label, `≤${r.val}`]); }
  return { total, parts, err, has: rows.length > 0 || fx.length > 0 };
}

// Clicking a save/skill total opens its breakdown and bonus rows. Totals are always recalculated, so they are read-only on the sheet.
// "原初秩序：术师 +{max(1, wis_mod)} · ✨万事通" for the Variables tab.
const bonusSummary = line => [
  ...(bonuses[lineName(line)] ?? []).filter(r => r.v.trim()).map(r => `${r.n.trim() || tx('加值', 'Bonus')} ${OP_ICON[r.op]}${r.v}`),
  ...lineEffects(line).map(e => `✨${e.name}`)].join(' · ');

function openBonusPop(line, anchor = line.querySelector('input')) {
  const input = line.querySelector('input'), name = lineName(line);
  const title = Object.assign(document.createElement('p'), { className: 'q', textContent: tx(VARS[VAR_OF.get(input)].zh, name) });
  const sum = Object.assign(document.createElement('p'), { className: 'bp-sum' });
  const list = Object.assign(document.createElement('div'), { className: 'bp-rows' });
  const mk = (tag, props) => Object.assign(document.createElement(tag), props);
  const rows = () => (bonuses[name] ??= []);
  const changed = () => { update(); showSum(); };
  const showSum = () => {
    const r = lineTotal(line, toNum(renderField(field(`${ABILITIES.find(a => field(`${a} score`).closest('.ab').contains(line))} modifier`)).text) ?? 0,
      toNum(renderField(field('Proficiency bonus')).text) ?? 2);
    sum.textContent = `${r.parts.map(([l, v]) => `${l} ${v}`).join(' · ')} = ${signed(r.total)}`;
    sum.classList.toggle('tpl-err', !!r.err);
    sum.title = r.err;
  };
  const drawRows = () => list.replaceChildren(...rows().map((r, i) => {
    const op = mk('button', { type: 'button', className: 'bp-op', textContent: OP_ICON[r.op],
      title: tx('+ 加 · = 设为 · ≥ 至少 · ≤ 至多（点击切换）', '+ add · = set · ≥ at least · ≤ at most (click to change)') });
    op.addEventListener('click', () => { r.op = OPS[(OPS.indexOf(r.op) + 1) % OPS.length]; op.textContent = OP_ICON[r.op]; changed(); });
    const n = mk('input', { className: 'bp-name', value: r.n, placeholder: tx('名称', 'Name') });
    n.addEventListener('input', () => { r.n = n.value; showSum(); });
    const v = mk('input', { className: 'vt-raw', value: r.v, placeholder: '{max(1, wis_mod)}' });
    v.setAttribute('aria-label', `${name} bonus ${i + 1} formula`);
    v.addEventListener('input', () => { r.v = v.value; changed(); });
    const del = mk('button', { type: 'button', className: 'bp-del', textContent: '✕', title: tx('删除', 'Remove') });
    del.addEventListener('click', () => { rows().splice(i, 1); drawRows(); changed(); });
    const row = mk('div', { className: 'bp-row' });
    row.append(op, n, v, del);
    return row;
  }));
  const add = mk('button', { type: 'button', className: 'bp-add', textContent: tx('+ 加值', '+ Add bonus') });
  add.addEventListener('click', () => { rows().push({ n: '', op: '+', v: '' }); drawRows(); list.lastChild.querySelector('.bp-name').focus(); });
  drawRows();
  showPop(anchor, title, sum, list, add);
  showSum();
  (list.querySelector('.vt-raw') ?? add).focus();
}
// Ability score with a background bonus: hovering the ability box shows the typed base in the circle and the
// bonus beside it (focus shows the base too, via focusin). Screen only.
document.querySelectorAll('.score').forEach(box => {
  const input = box.querySelector('.mod');
  box.append(Object.assign(document.createElement('span'), { className: 'sbonus' }));
  box.addEventListener('mouseenter', () => { if (scoreBonus(VAR_OF.get(input)) && input !== document.activeElement) input.value = renderRaw(rawOf(input)).text; });
  box.addEventListener('mouseleave', () => showField(input));
});
LINES.forEach(line => {
  const input = line.querySelector('input');
  input.readOnly = true;
  input.addEventListener('click', () => openBonusPop(line));
});

// Computed fields start on auto.
for (const [name, v] of Object.entries(VARS)) if (v.auto) setRaw(varEl(name), '');

console.assert(renderRaw('{1 + 2 * 3}').text === '7' && renderRaw('{floor((15 - 10) / 2)}').text === '2' && renderRaw('a{nope}').err, 'renderRaw');
