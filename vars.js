// Variables: "{expr}" in any sheet text field shows its value, e.g. "DC {spell_save_dc}" -> "DC 13",
// "{spell_mod + 2}" -> "5". Expressions allow numbers, variables, + - * / ( ) and floor/ceil/min/max.
// Computed fields (proficiency bonus, ability modifiers, spell stats) hold a formula by default ("auto");
// typing over one keeps the typed value until it is cleared or reset with ↺ in the Variables table.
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
  prof_bonus: { label: 'Proficiency bonus', zh: '熟练加值', auto: () => '{2 + floor((level - 1) / 4)}', signed: true },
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
function renderRaw(raw, stack = []) {
  let err = '';
  const text = raw.replace(/\{([^{}]*)\}/g, (all, e) => {
    try {
      const v = evalExpr(e, stack);
      if (v === null) return '';
      if (VARS[e.trim()]?.signed) return signed(v); // "{spell_attack}" -> "+6", like the field shows it
      return String(Math.round(v * 100) / 100);
    } catch (x) { err ||= x.message; return all; }
  });
  return { text, err };
}

function renderField(el, stack = []) {
  const name = VAR_OF.get(el);
  const r = renderRaw(rawOf(el), name ? [...stack, name] : stack);
  if (name && VARS[name].signed && /^-?\d+$/.test(r.text)) r.text = signed(+r.text);
  return r;
}

const showField = el => {
  if (el === document.activeElement) return;
  const { text, err } = renderField(el);
  el.value = text;
  el.classList.toggle('tpl-err', !!err);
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
  } else if (raw.includes('{')) el.dataset.raw = raw;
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

// ---- Variables table (settings panel) ----
let varTable = null;
function openVarTable(anchor) {
  const rows = Object.entries(VARS).map(([name, v]) => {
    const tr = document.createElement('tr');
    const code = Object.assign(document.createElement('code'), { textContent: `{${name}}` });
    const label = Object.assign(document.createElement('td'), { textContent: tx(v.zh, v.label) });
    const val = document.createElement('td');
    const input = Object.assign(document.createElement('input'), { className: 'vt-raw' });
    input.setAttribute('aria-label', `${name} formula`);
    const reset = Object.assign(document.createElement('button'), { type: 'button', textContent: '↺', title: tx('恢复自动计算', 'Back to auto') });
    if (!v.auto) reset.hidden = true;
    input.addEventListener('change', () => { setRaw(varEl(name), input.value); update(); });
    reset.addEventListener('click', () => { setRaw(varEl(name), ''); update(); });
    const td = (...kids) => { const c = document.createElement('td'); c.append(...kids); return c; };
    tr.append(td(code), label, val, td(input), td(reset));
    return { tr, name, val, input, reset };
  });
  const table = document.createElement('table');
  table.className = 'vt';
  const head = document.createElement('tr');
  [tx('变量', 'Variable'), tx('名称', 'Field'), tx('数值', 'Value'), tx('公式 / 数值', 'Formula / value'), ''].forEach(h => head.append(Object.assign(document.createElement('th'), { textContent: h })));
  table.append(head, ...rows.map(r => r.tr));
  const note = Object.assign(document.createElement('p'), { className: 'vt-note',
    textContent: tx('在任何文字栏输入 {变量} 会显示数值，例如 DC {spell_save_dc}。红色 = 公式有误或循环引用。',
      'Type {variable} in any text field to show its value, e.g. DC {spell_save_dc}. Red = bad formula or a loop.') });
  varTable = { rows };
  const p = showPop(anchor, note, table);
  p.classList.add('vars-pop');
  refreshVarTable();
}
function refreshVarTable() {
  if (!varTable || !document.querySelector('.vars-pop')) { varTable = null; return; }
  for (const r of varTable.rows) {
    const el = varEl(r.name), { text, err } = renderField(el);
    r.val.textContent = err ? '⚠' : text;
    r.tr.classList.toggle('err', !!err);
    r.tr.title = err;
    if (r.input !== document.activeElement) r.input.value = rawOf(el);
    r.reset.disabled = isAuto(el);
  }
}
document.getElementById('vars-btn').addEventListener('click', e => openVarTable(e.currentTarget));

// Computed fields start on auto.
for (const [name, v] of Object.entries(VARS)) if (v.auto) setRaw(varEl(name), '');

console.assert(renderRaw('{1 + 2 * 3}').text === '7' && renderRaw('{floor((15 - 10) / 2)}').text === '2' && renderRaw('a{nope}').err, 'renderRaw');
