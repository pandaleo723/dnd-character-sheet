// Sheet label language (English / 中文), shared with the picker language. Only the printed labels change; field keys (aria-label)
// and saved JSON stay English. Chinese wording follows the Chinese Canva version of the template.

const SHEET_ZH = {
  'Race': '种族', 'Background': '背景', 'Proficiency bonus': '熟练加值', 'Character name': '角色名字',
  'Exp:': 'EXP:', "Player's name": '玩家名字', 'Class & level': '职业 & 等级', 'Sub class': '子职业',
  'Properties': '属性', 'Skills': '技能', 'Saving': '豁免',
  'Strength': '力量', 'Dexterity': '敏捷', 'Constitution': '体质', 'Intelligence': '智力', 'Wisdom': '感知', 'Charisma': '魅力',
  'Athletics': '运动', 'Acrobatics': '体操', 'Sleight of Hand': '巧手', 'Stealth': '隐匿',
  'Arcana': '奥秘', 'History': '历史', 'Investigation': '调查', 'Nature': '自然', 'Religion': '宗教',
  'Animal Handling': '驯兽', 'Insight': '洞悉', 'Medicine': '医药', 'Perception': '察觉', 'Survival': '求生',
  'Deception': '欺瞒', 'Intimidation': '威吓', 'Performance': '表演', 'Persuasion': '游说',
  'Passive perception': '被动察觉', 'Size': '体型', 'Armor': '护甲', 'Shield': '持盾',
  'Max HP': '生命上限', 'HP': '生命', 'Temp HP': '临时生命', 'Initiative': '先攻', 'Speed': '速度',
  'Success': '成功', 'Death saving': '死亡豁免', 'Failure': '失败', 'Hit dice:': '生命骰:', 'Exhaustion': '力竭',
  'Attacks & Spellcasting': '攻击 & 施法', 'Name': '名称', 'ATK / DC': '命中 / DC', 'Damage / Type': '伤害 / 类型', 'Remark': '备注',
  'Class Abilities': '职业能力', 'Proficiencies': '熟练', 'Language': '语言', 'Weapon': '武器', 'Tool': '工具',
  'Race Features': '种族特性', 'Feat': '专长', 'Character design': '角色设计',
  'Coins': '钱币', 'Bag': '背包', 'Attuned item 1': '同调物品 1', 'Attuned item 2': '同调物品 2', 'Attuned item 3': '同调物品 3',
  'Background & Personality': '背景故事 & 个性特点',
  'Spellcasting ability': '施法关键属性', 'Spell ability modifier': '施法属性调整值',
  'Spell saving throw DC': '法术豁免DC', 'Spell attack roll bonus': '法术攻击加值', 'Spell Slots': '法术位',
  'LV1': '1环', 'LV2': '2环', 'LV3': '3环', 'LV4': '4环', 'LV5': '5环', 'LV6': '6环', 'LV7': '7环', 'LV8': '8环', 'LV9': '9环',
  'Spell': '法术', 'LV': '环阶', 'Casting time': '施法时间', 'Range': '施法距离', 'Components': '施法条件',
};

// Every translatable text node on the pages, with its English text.
const sheetLabels = [];
{
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    const en = n.nodeValue.trim();
    if (SHEET_ZH[en] && n.parentElement.closest('.page')) sheetLabels.push([n, en]);
  }
}

// Follows the same Language setting as the pickers (#lang-opt, saved by app.js).
function setSheetLang(lang) {
  for (const [n, en] of sheetLabels) n.nodeValue = lang === 'zh' ? SHEET_ZH[en] : en;
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
}

setSheetLang(prefs.lang);
langSelect.addEventListener('change', () => setSheetLang(langSelect.value));
