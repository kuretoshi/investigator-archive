export const gameNames = { coc: 'クトゥルフ神話TRPG', emoklore: 'エモクロアTRPG', shinobigami: 'シノビガミ' };
export const ruleOptions = { 6: 'クトゥルフ神話TRPG 6版', 7: '新クトゥルフ神話TRPG 7版', emoklore: gameNames.emoklore, shinobigami: gameNames.shinobigami };
export const ruleKey = sheet => sheet.system === 'emoklore' || sheet.system === 'shinobigami' ? sheet.system : String(sheet.edition === 7 ? 7 : 6);
export const ruleName = sheet => ruleOptions[ruleKey(sheet)];

export const emoAbilities = { body: '身体', dexterity: '器用', mind: '精神', senses: '五感', intellect: '知力', charm: '魅力', social: '社会', fortune: '運勢' };
export const emotions = { surface: '表', hidden: '裏', roots: 'ルーツ' };
export const emoMarkers = { base: 'ベース技能', normal: '通常技能', ex: 'EX技能', custom: '独自技能' };
export const shinobiFields = {
  player: 'プレイヤー', race: 'キャラクター種別', regulation: 'レギュレーション', clan: '上位流派', subclan: '流派・下位流派',
  clanRule: '流儀', enemy: '仇敵', rank: '階級', exp: '功績点', cover: '表の顔', belief: '信念',
};
export const shinobiScenario = { scenarioName: 'シナリオ名', gm: 'GM', date: '日時', pc: 'PC番号', mission: '使命', introduction: '導入' };
export const shinobiCategories = ['器術', '体術', '忍術', '謀術', '戦術', '妖術'];
export const shinobiNinpo = { name: '忍法名', type: 'タイプ', skill: '指定特技', range: '間合', cost: 'コスト', effect: '効果', page: '参照', hidden: '秘匿' };
export const shinobiOugi = { name: '奥義名', skill: '指定特技', effect: '効果', detail: '演出・改造', page: '参照' };
export const shinobiBackgrounds = { name: '背景名', type: '種別', points: '功績点', effect: '効果', page: '参照' };
export const shinobiRelations = { name: '相手', emotion: '感情', location: '居所', secret: '秘密', ougi: '奥義情報' };
export const shinobiTools = { name: '忍具名', count: '個数', detail: '効果' };

const emoCatalog = {
  body: [
    ['athletics_base', '運動'], ['speed', 'スピード'], ['strength', 'ストレングス'], ['acrobat', 'アクロバット'],
    ['dive', 'ダイブ'], ['melee_base', '格闘'], ['martial_art', '武術'], ['secret_art', '奥義', 'ex'],
    ['survival_base', '生存'], ['endurance', '耐久'],
  ],
  dexterity: [
    ['investigation_base', '調査'], ['mapping', 'マッピング'], ['throw_base', '投擲'], ['shooting', '射撃', 'ex'],
    ['medicine', '医術'], ['craft_base', '細工'], ['technique', '技巧'], ['art', '芸術'], ['pilot', '操縦'], ['concealment', '隠匿'],
  ],
  mind: [['intuition', '直感'], ['sixth_sense', '霊感', 'ex'], ['psychology', '心理'], ['ego_base', '自我'], ['guts', '根性']],
  senses: [['appraisal', '鑑定'], ['perception_base', '知覚'], ['keen_eye', '観察眼'], ['listen', '聞き耳'], ['taste_test', '毒見'], ['danger_sense', '危機察知'], ['well_informed', '事情通']],
  intellect: [['search', '検索'], ['insight', '洞察'], ['debate', 'ディベート'], ['knowledge_base', '知識'], ['expertise', '専門知識'], ['first_aid_base', '手当て'], ['resuscitation', '蘇生', 'ex'], ['cipher', '暗号'], ['cyber', '電脳']],
  charm: [['negotiation_base', '交渉'], ['fascination', '魅了']],
  social: [['socializing', '社交術'], ['news_base', 'ニュース'], ['industry', '業界']],
  fortune: [['luck_base', '幸運'], ['great_luck', '強運', 'ex']],
};

export function emoSkillDefaults() {
  return Object.entries(emoCatalog).flatMap(([ability, rows]) => rows.map(([id, name, type]) => {
    const marker = type || (id.endsWith('_base') ? 'base' : 'normal');
    return { id, name, specialty: '', marker, level: marker === 'base' ? 1 : 0, ability, abilityAuto: true, target: null };
  }));
}

export function emoTarget(row, abilities) {
  if (row.target != null) return row.target;
  const ability = abilities[row.ability];
  if (ability == null) return null;
  if (row.id === 'resuscitation' || row.id === 'first_aid_base') return Math.ceil(ability / 2);
  if (row.marker === 'base') return ability;
  return ability + (row.level ?? 0);
}

export function emoVitals(abilities) {
  return {
    HP: abilities.body == null ? null : abilities.body + 10,
    MP: abilities.mind == null || abilities.intellect == null ? null : abilities.mind + abilities.intellect,
  };
}

export const shinobiMatrix = [
  ['絡繰術', '騎乗術', '生存術', '医術', '兵糧術', '異形化'],
  ['火術', '砲術', '潜伏術', '毒術', '鳥獣術', '召喚術'],
  ['水術', '手裏剣術', '遁走術', '罠術', '野戦術', '死霊術'],
  ['針術', '手練', '盗聴術', '調査術', '地の利', '結界術'],
  ['仕込み', '身体操術', '腹話術', '詐術', '意気', '封術'],
  ['衣装術', '歩法', '隠形術', '対人術', '用兵術', '言霊術'],
  ['縄術', '走法', '変装術', '遊芸', '記憶術', '幻術'],
  ['登術', '飛術', '香術', '九ノ一の術', '見敵術', '瞳術'],
  ['拷問術', '骨法術', '分身の術', '傀儡の術', '暗号術', '千里眼の術'],
  ['壊器術', '刀術', '隠蔽術', '流言の術', '伝達術', '憑依術'],
  ['掘削術', '怪力', '第六感', '経済力', '人脈', '呪術'],
];

export const shinobiId = (row, column) => `${row}:${column}`;
export const cellId = id => /^([0-9]|10):[0-5]$/.test(id);
export const cellCoords = id => id.split(':').map(Number);

export function shinobiTarget(settings, row, column) {
  let target = Infinity;
  const costs = Array.from({ length: 5 }, (_, gap) => settings.gaps.includes(gap) ? 1 : 2);
  for (const skill of settings.learned) {
    const [sy, sx] = cellCoords(skill.id);
    if (settings.damaged.includes(sx) || skill.disabled) continue;
    const left = Math.min(sx, column);
    const right = Math.max(sx, column);
    const across = costs.slice(left, right).reduce((sum, cost) => sum + cost, 0);
    const around = settings.wrapColumns ? costs.reduce((sum, cost) => sum + cost, settings.wrapGap ? 1 : 2) - across : Infinity;
    const down = Math.abs(row - sy);
    const up = settings.wrapRows ? shinobiMatrix.length - down : Infinity;
    target = Math.min(target, 5 + Math.min(across, around) + Math.min(down, up));
  }
  return Number.isFinite(target) ? target : null;
}
