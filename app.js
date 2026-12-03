// Auto-fill derived numbers using D&D 2024 (XPHB) rules:
// ability modifiers, saving throws, skills, passive perception, initiative,
// proficiency bonus (from the level in "Class & level") and spellcasting stats.
// Derived fields stay editable; they are recalculated when a source field changes.

const field = label => document.querySelector(`[aria-label="${label}"]`);
const ABILITIES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];
// Accepts English short/long names and Chinese names in "Spellcasting ability".
const ABILITY_ALIAS = { str: 0, dex: 1, con: 2, int: 3, wis: 4, cha: 5, 力量: 0, 敏捷: 1, 体质: 2, 智力: 3, 感知: 4, 魅力: 5 };
const SOURCES = [...ABILITIES.map(a => `${a} score`), 'Class and level', 'Proficiency bonus', 'Spellcasting ability'];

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
  const levels = field('Class and level').value.match(/\d+/g);
  const level = levels ? +levels[levels.length - 1] : null;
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
