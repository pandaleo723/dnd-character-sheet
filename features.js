// Features (class features, feats, species traits) that change numbers on the sheet.
// A character stores only the ids of its active features (data.features in character.js), not text:
// the sheet's text fields are free text and are never parsed. Turn features on in the ✨ tab of the settings panel.
// Effect: { add: <target>, value: "{formula}", if?: 'not_proficient' }
//   target: a save/skill bonus variable from vars.js (nature_bonus, wis_save_bonus, ...) or 'all_skills'.
//   Several effects on one target are summed; each shows as its own line in the save/skill popup.
// shortcut: only "add" effects on saves/skills for now; add set/min/max and HP/AC targets when a feature needs them.
// Uses VAR_OF, renderRaw(), toNum(), tx(), showTab() from vars.js / app.js.

const FEATURES = [
  {
    id: 'magician|druid|xphb', name: { zh: '原初秩序：术师', en: 'Primal Order: Magician' }, src: { zh: '德鲁伊 1级', en: 'Druid 1' },
    effects: [
      { add: 'arcana_bonus', value: '{max(1, wis_mod)}' },
      { add: 'nature_bonus', value: '{max(1, wis_mod)}' },
    ],
  },
  {
    id: 'jack of all trades|bard|xphb', name: { zh: '万事通', en: 'Jack of All Trades' }, src: { zh: '吟游诗人 2级', en: 'Bard 2' },
    effects: [{ add: 'all_skills', value: '{floor(prof_bonus / 2)}', if: 'not_proficient' }],
  },
];
const FEATURE_BY_ID = new Map(FEATURES.map(f => [f.id, f]));

// Active feature ids of the open character. Unknown ids (e.g. from a rule pack not loaded) are kept.
let activeFeatures = new Set();
const getFeatures = () => [...activeFeatures];
const setFeatures = ids => {
  activeFeatures = new Set((Array.isArray(ids) ? ids : []).filter(id => typeof id === 'string'));
  if (!document.getElementById('vo-feats').hidden) buildFeatList();
};

// Effects on one save/skill line: [{ name, value, err }] (value is a number, 0 on error).
function lineEffects(line) {
  const target = VAR_OF.get(line.querySelector('.bonus'));
  const isSkill = !!line.closest('.sk'), proficient = line.querySelector('.pf').dataset.p !== '0';
  const out = [];
  for (const id of activeFeatures) {
    const f = FEATURE_BY_ID.get(id);
    for (const e of f?.effects ?? []) {
      if (!(e.add === target || (e.add === 'all_skills' && isSkill))) continue;
      if (e.if === 'not_proficient' && proficient) continue;
      const r = renderRaw(e.value);
      out.push({ name: tx(f.name.zh, f.name.en), value: r.err ? 0 : toNum(r.text) ?? 0, err: r.err });
    }
  }
  return out;
}

// ✨ tab: one checkbox per known feature.
function buildFeatList() {
  const note = Object.assign(document.createElement('p'), { className: 'vt-note',
    textContent: tx('勾选此角色拥有的特性，相关数值会自动加上（点击豁免/技能数值可看明细）。',
      'Tick the features this character has; their bonuses are added for you (click a save/skill number to see the breakdown).') });
  const items = FEATURES.map(f => {
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: activeFeatures.has(f.id) });
    box.addEventListener('change', () => {
      if (box.checked) activeFeatures.add(f.id); else activeFeatures.delete(f.id);
      update();
    });
    const label = document.createElement('label');
    label.append(box, `${tx(f.name.zh, f.name.en)} `, Object.assign(document.createElement('small'), { textContent: tx(f.src.zh, f.src.en) }));
    return label;
  });
  document.getElementById('vo-feats').replaceChildren(note, ...items);
}
langSelect.addEventListener('change', () => { if (!document.getElementById('vo-feats').hidden) buildFeatList(); });

console.assert(FEATURES.every(f => f.effects.every(e => e.add === 'all_skills' || VARS[e.add])), 'feature targets');
