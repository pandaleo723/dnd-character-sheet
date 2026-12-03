// Shared labels from the Roll20 Utils extension (ChormeExtension/src/shared/settings.js @ 1cf3284), plus sheet shims.

var R20U = (globalThis.R20U ??= {});

/** Spellcasting classes in the spell data; values match Roll20's attr_class options. */
R20U.SPELL_CLASSES = ["Artificer", "Bard", "Cleric", "Druid", "Paladin", "Ranger", "Sorcerer", "Warlock", "Wizard"];

R20U.CLASS_NAMES = {
  Artificer: { zh: "奇械师", en: "Artificer" },
  Bard: { zh: "吟游诗人", en: "Bard" },
  Cleric: { zh: "牧师", en: "Cleric" },
  Druid: { zh: "德鲁伊", en: "Druid" },
  Paladin: { zh: "圣武士", en: "Paladin" },
  Ranger: { zh: "游侠", en: "Ranger" },
  Sorcerer: { zh: "术士", en: "Sorcerer" },
  Warlock: { zh: "魔契师", en: "Warlock" },
  Wizard: { zh: "法师", en: "Wizard" },
};

R20U.SCHOOL_NAMES = {
  abjuration: { zh: "防护系", en: "Abjuration" },
  conjuration: { zh: "咒法系", en: "Conjuration" },
  divination: { zh: "预言系", en: "Divination" },
  enchantment: { zh: "附魔系", en: "Enchantment" },
  evocation: { zh: "塑能系", en: "Evocation" },
  illusion: { zh: "幻术系", en: "Illusion" },
  necromancy: { zh: "死灵系", en: "Necromancy" },
  transmutation: { zh: "变化系", en: "Transmutation" },
};

R20U.ABILITY_NAMES = {
  Strength: { zh: "力量", en: "Strength" },
  Dexterity: { zh: "敏捷", en: "Dexterity" },
  Constitution: { zh: "体质", en: "Constitution" },
  Intelligence: { zh: "智力", en: "Intelligence" },
  Wisdom: { zh: "感知", en: "Wisdom" },
  Charisma: { zh: "魅力", en: "Charisma" },
};

// Shim: species panel reads the sheet's race field to start on that species.
R20U.sheetField = (attr) => (attr === "race" ? document.querySelector('[aria-label="Race"]') : null);
