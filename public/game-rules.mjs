export const gameNames = {
  coc: 'クトゥルフ神話TRPG', emoklore: 'エモクロアTRPG', shinobigami: 'シノビガミ',
  insane: 'インセイン', dx3: 'ダブルクロス The 3rd Edition',
  gaiacare: 'ガイアケアTRPG', '10_st': '10_st（ロスト）',
};
export const ruleOptions = {
  6: 'クトゥルフ神話TRPG 6版', 7: '新クトゥルフ神話TRPG 7版', emoklore: gameNames.emoklore, shinobigami: gameNames.shinobigami,
  insane: gameNames.insane, dx3: gameNames.dx3,
  gaiacare: gameNames.gaiacare, '10_st': gameNames['10_st'],
};
export const ruleKey = sheet => sheet.system !== 'coc' && Object.hasOwn(gameNames, sheet.system) ? sheet.system : String(sheet.edition === 7 ? 7 : 6);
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

export const extraGames = {
  gaiacare: {
    abilities: { ...emoAbilities, fortune: '真価' },
    status: ['HP', 'MP', 'オリジン'],
    profile: { species: '種別', origin: 'オリジン' },
    derived: { permanent: '永続上昇', abilityBonus: '能力値ポイント補正', skillBonus: '技能ポイント補正' },
    sections: {
      traits: {
        title: '技能・残響',
        fields: { surface: '表の感情', hidden: '裏の感情', roots: 'ルーツ' },
        tables: {
          talents: { title: '技能', columns: { name: '技能名', specialty: '専門分野', level: 'Lv', ability: '参照能力', target: '判定値', fused: '融化' } },
          echoes: { title: '残響', columns: { name: 'シナリオ', emotion: '感情', consumed: '消費済み' } },
        },
      },
      gear: {
        title: '装備・アイテム',
        tables: {
          weapons: { title: '武器', columns: { name: '武器名', skill: '技能', damage: 'ダメージ', range: '射程', attacks: '攻撃回数', ammo: '装弾数', detail: 'メモ' } },
          items: { title: '所持品', columns: { name: '品名', count: '個数', detail: 'メモ' } },
        },
      },
    },
  },
  '10_st': {
    abilities: {},
    status: [],
    profile: { explodeName: 'エクスプロード名', explodeAbility: 'エクスプロード能力', demonName: '契約悪魔の名前', demonNature: '性格', demonLayer: '階層', demonAppearance: '見た目' },
    sections: {
      gear: {
        title: '装備・アイテム',
        tables: {
          weapons: { title: '武器', columns: { name: '武器名', skill: '技能', damage: 'ダメージ', range: '射程', attacks: '攻撃回数', ammo: '装弾数', detail: 'メモ' } },
          items: { title: '所持品', columns: { name: '品名', count: '個数', detail: 'メモ' } },
        },
      },
    },
  },
  insane: {
    abilities: {},
    status: ['生命力', '正気度', 'プロット'],
    profile: { player: 'プレイヤー', version: 'ルール区分', curiosity: '好奇心', fear: '恐怖心', personality: '性格', exp: '功績点' },
    sections: {
      traits: {
        title: '特技・アビリティ',
        tables: {
          talents: { title: '特技', columns: { name: '特技名', group: '分野', target: '目標値', hidden: '秘匿' } },
          powers: { title: 'アビリティ', columns: { name: 'アビリティ名', type: 'タイプ', skill: '指定特技', effect: '効果・メモ', page: '参照' } },
          items: { title: 'アイテム・プロップ', columns: { name: '名称', count: '個数', effect: '効果・メモ' } },
        },
      },
      scenario: {
        title: 'シナリオ・関係', fields: { scenarioName: 'シナリオ名', gm: 'GM', date: '日時', pc: 'PC番号', mission: '使命', introduction: '導入' },
        tables: {
          relationships: { title: '人物関係', columns: { name: '相手', emotion: '感情', location: '居所', secret: '秘密を取得' } },
          madness: { title: '狂気（PC内のみ）', columns: { name: '狂気', trigger: 'トリガー', effect: '説明', revealed: '顕在化' } },
        },
      },
    },
  },
  dx3: {
    abilities: { body: '肉体', sense: '感覚', mind: '精神', social: '社会' },
    status: ['HP', '侵蝕率', 'ロイス'],
    profile: { player: 'プレイヤー', codeName: 'コードネーム', works: 'ワークス', cover: 'カヴァー', syndrome1: 'シンドローム1', syndrome2: 'シンドローム2', syndrome3: 'シンドローム3', exp: '経験点' },
    derived: { initiative: '行動値', move: '戦闘移動', fullMove: '全力移動', standing: '常備化ポイント', savings: '財産ポイント', baseErosion: '基本侵蝕率' },
    sections: {
      techniques: {
        title: '技能・エフェクト',
        tables: {
          talents: { title: '技能', columns: { name: '技能名', ability: '参照能力', value: '技能値' } },
          powers: { title: 'エフェクト', columns: { name: 'エフェクト名', level: 'Lv', timing: 'タイミング', skill: '技能', difficulty: '難易度', target: '対象', range: '射程', cost: '侵蝕値', limit: '制限', effect: '効果・メモ', page: '参照' } },
          combos: { title: 'コンボ', columns: { name: 'コンボ名', skill: '技能', dice: 'ダイス', critical: 'C値', value: '固定値', attack: '攻撃力', cost: '侵蝕値', effect: '条件・効果' } },
        },
      },
      life: {
        title: 'ライフパス・ロイス', fields: { origin: '出自', experience: '経験', encounter: '邂逅', awakening: '覚醒', impulse: '衝動' },
        tables: {
          relationships: { title: 'ロイス', columns: { name: '対象', type: '種別', positive: 'ポジティブ', negative: 'ネガティブ', expressed: '表の感情', titus: 'タイタス', detail: 'メモ' } },
          memories: { title: 'メモリー', columns: { name: '対象', emotion: '感情', detail: 'メモ' } },
        },
      },
      gear: {
        title: '装備・アイテム',
        tables: {
          weapons: { title: '武器', columns: { name: '武器名', type: '種別', skill: '技能', value: '命中', attack: '攻撃力', guard: 'ガード', range: '射程', detail: 'メモ' } },
          armour: { title: '防具', columns: { name: '防具名', type: '種別', dodge: 'ドッジ', initiative: '行動修正', armour: '装甲値', detail: 'メモ' } },
          items: { title: 'アイテム', columns: { name: '品名', count: '個数', standing: '常備化', exp: '経験点', effect: '効果・メモ' } },
        },
      },
    },
  },
};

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
