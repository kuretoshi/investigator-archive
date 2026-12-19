import { cellCoords, cellId, emoAbilities, emoSkillDefaults, emoTarget, emoVitals, shinobiCategories, shinobiMatrix, shinobiId } from './game-rules.mjs';
import { abilities, allocateSkill, blank, categories, list, nameParts, normalize, number, sharedMemo, skillKey, string, webUrl } from './model.mjs';

const sgBaseFields = { player: 'player', race: 'race', regulation: 'regulation', clan: 'upperstyle', subclan: 'substyle',
  clanRule: 'stylerule', enemy: 'foe', rank: 'level', exp: 'exp', cover: 'cover', belief: 'belief' };
const sgScenarioFields = { scenarioName: 'name', gm: 'gamemaster', date: 'datetime', pc: 'pcno', mission: 'mission', introduction: 'handout' };
const sgNinpoFields = { name: 'name', type: 'type', skill: 'targetSkill', range: 'range', cost: 'cost', effect: 'effect', page: 'page' };
const sgOugiFields = { name: 'name', skill: 'skill', effect: 'effect', detail: 'explain', page: 'page' };
const sgBackgroundFields = { name: 'name', type: 'type', points: 'point', effect: 'effect', page: 'page' };
const sgRelationsFields = { name: 'name', location: 'place', secret: 'secret', ougi: 'specialEffect' };
const sgToolsFields = { name: 'name', count: 'count', detail: 'effect' };
const sgEmotions = {
  '1': ['', '共感', '友情', '愛情', '忠誠', '憧憬', '狂信'],
  '2': ['', '不信', '怒り', '妬み', '侮蔑', '劣等感', '殺意'],
};
const sgClans = { af: '斜歯忍軍', ab: '鞍馬神流', bc: 'ハグレモノ', cd: '比良坂機関', de: '私立御斎学園', e: '隠忍の血統' };
const int = value => value == null ? null : Math.trunc(value);
const note = rows => list(rows).flatMap(row => row?.locked || !row?.body ? [] : [[row.title, row.body].filter(Boolean).join('\n')]).join('\n\n');
const readFields = (raw, fields) => Object.fromEntries(Object.entries(fields).map(([local, remote]) => [local, raw?.[remote]]));
const writeFields = (raw, fields) => Object.fromEntries(Object.entries(fields).map(([local, remote]) => [remote, string(raw[local])]));
const stat = (current, maximum = current) => ({ value: number(current), max: number(maximum) });
const enabled = value => value === true || value === 1 || value === '1';
const checkedZero = value => enabled(value) || value === '0' || value === 0;

const charashItem = row => ({ name: row?.name, count: row?.quantity, detail: row?.note });
const toCharashItem = row => ({ name: row.name, quantity: row.count, note: row.detail });
const charashSkillCategories = { combat: '戦闘', search: '探索', action: '行動', negotiate: '交渉', knowledge: '知識' };
const commonCocSkills = {
  dodge: '回避', throw: '投擲', first_aid: '応急手当', locksmith: '鍵開け', listen: '聞き耳', psychoanalysis: '精神分析',
  track: '追跡', climb: '登攀', library_use: '図書館', spot_hidden: '目星', drive_auto: '運転', mechanical_repair: '機械修理',
  operate_heavy_machinery: '重機械操作', ride: '乗馬', swim: '水泳', pilot: '操縦', jump: '跳躍', electrical_repair: '電気修理',
  navigate: 'ナビゲート', disguise: '変装', fast_talk: '言いくるめ', credit_rating: '信用', persuade: '説得',
  language_own: '母国語', language_other: 'ほかの言語', medicine: '医学', occult: 'オカルト', cthulhu_mythos: 'クトゥルフ神話',
  accounting: '経理', archaeology: '考古学', computer_use: 'コンピューター', psychology: '心理学', anthropology: '人類学',
  electronics: '電子工学', law: '法律', history: '歴史',
};
const charashCocSkills = {
  6: { ...commonCocSkills, kick: 'キック', grapple: '組みつき', fist: 'こぶし／パンチ', headbutt: '頭突き', martial_arts: 'マーシャルアーツ',
    handgun: '拳銃', smg: 'サブマシンガン', shotgun: 'ショットガン', machine_gun: 'マシンガン', rifle: 'ライフル',
    conceal: '隠す', hide: '隠れる', sneak: '忍び歩き', photography: '写真術', craft: '製作', bargain: '値切り',
    chemistry: '化学', art: '芸術', biology: '生物学', geology: '地質学', astronomy: '天文学', natural_history: '博物学', physics: '物理学', pharmacy: '薬学' },
  7: { ...commonCocSkills, fighting: '近接戦闘', firearms: '射撃', demolitions: '爆破', artillery: '砲', sleight_of_hand: '手さばき', stealth: '隠密',
    appraise: '鑑定', read_lips: '読唇術', art_craft: '芸術/製作', diving: 'ダイビング', animal_handling: '動物使い',
    intimidate: '威圧', charm: '魅惑', science: '科学', natural_world: '自然', survival: 'サバイバル', lore: '伝承', hypnosis: 'ヒプノーシス' },
};
const charashSkillIds = Object.fromEntries(Object.entries(charashCocSkills).map(([edition, catalog]) => [edition,
  new Map(Object.entries(catalog).map(([id, name]) => [skillKey(name), id]))]));
const skillAliases = new Map([
  ['こぶし', 'fist'], ['コンピュータ', 'computer_use'], ['信用度', 'credit_rating'], ['他の言語', 'language_other'],
  ['その他の言語', 'language_other'], ['芸術制作', 'art_craft'], ['芸術製作', 'art_craft'],
]);

export function charashMainImage(raw, accepts) {
  const candidates = list(raw.images).filter(row => row && accepts(row));
  return candidates.find(row => row.main === true) ?? candidates[0];
}

export const charashSystems = ['emoklore', 'gaiacare', 'coc6', 'coc7', '10_st'];
export const charashFileLimit = 200;
const charashHost = 'https://charash.jp';
const validCharashId = value => /^[\w-]{4,80}$/.test(string(value));
const mainValue = item => number(item?.value) ?? number(item?.override) ?? number(item?.base) ?? number(item);
const charashItems = profile => list(profile.belongings ?? profile.items).map(charashItem);
const charashWeapon = row => ({ ...charashItem(row), value: row?.skill?.name, damage: row?.damage, range: row?.range,
  attacks: row?.attacks, ammo: row?.ammo, malfunction: row?.malfunction, hp: row?.durability });

function charashProfile(raw, game, url, system) {
  const p = raw.profile || {};
  const token = validCharashId(raw.charash?.sourceToken) ? raw.charash.sourceToken : charashToken(url);
  const locked = [
    ...list(p.memos).filter(row => row?.locked), ...list(p.spoilerMemos), ...list(game.systemMemos).filter(row => row?.locked),
    ...list(game.backstory).filter(row => row?.locked).map(row => ({ title: row.label, body: row.text })),
  ];
  return {
    name: p.name, reading: p.nameKana, occupation: p.occupation, sex: p.gender, birthplace: p.origin,
    age: p.age?.value, height: p.height, weight: p.weight, hair: p.hairColor, eyes: p.eyeColor, tags: p.tags,
    state: p.lost ? 'lost' : 'active', portrait: charashMainImage(raw, row => webUrl(row.url))?.url,
    background: p.background, memo: [note(p.memos), note(game.systemMemos)].filter(Boolean).join('\n\n'),
    privateMemo: locked.filter(row => row?.body).map(row => [row.title, row.body].filter(Boolean).join('\n')).join('\n\n'),
    palette: game.palette, source: {
      kind: 'charash', url: token ? `${charashHost}/view/${token}/${system}` : url,
      original: { ...raw, systems: { [system]: game } },
    },
  };
}

function fromCharashEmoklore(raw, emo, view) {
  const p = raw.profile || {};
  const values = Object.fromEntries(Object.keys(emoAbilities).map(key => [key, number(emo.abilities?.[key]?.value) ?? number(emo.abilities?.[key]?.base)]));
  const defaults = emoVitals(values);
  const resonance = emo.resonance?.level;
  const skills = list(emo.skills).filter(skill => skill?.name && skill.marker !== 'resonance' && skill.id !== 'resonance').map(skill => {
    const row = { ...skill, target: null };
    if (number(skill.value) != null && emoTarget(row, values) !== number(skill.value)) row.target = skill.value;
    return row;
  });
  return normalize({
    ...view, system: 'emoklore',
    abilities: values, skills, status: {
      HP: stat(emo.derived?.hp?.value ?? emo.derived?.hp?.override ?? defaults.HP),
      MP: stat(emo.derived?.mp?.value ?? emo.derived?.mp?.override ?? defaults.MP),
      共鳴: stat(number(resonance?.value) ?? ((number(resonance?.acquired) ?? 1) + (number(resonance?.permanent) ?? 0)), 10),
    },
    emoklore: { emotions: emo.resonance?.emotions, permanent: resonance?.permanent, echoes: emo.echoes,
      abilityBonus: emo.points?.ability?.bonus, skillBonus: emo.points?.skill?.bonus },
    possessions: [...charashItems(p).map(row => ({ ...row, scope: 'profile' })), ...list(emo.items).map(charashItem)],
    weapons: list(emo.weapons).map(charashWeapon),
  });
}

function fromCharashCoc(raw, data, view, edition) {
  const d = data.derived || {};
  const economy = data.economy || {};
  const histories = list(data.backstory).filter(row => row?.text && !row.locked)
    .map(row => [row.label, row.text].filter(Boolean).join('：'));
  return normalize({
    ...view, system: 'coc', edition,
    abilities: Object.fromEntries(abilities.map(key => [key, mainValue(data.abilities?.[key])])),
    status: { HP: stat(mainValue(d.hp)), MP: stat(mainValue(d.mp)),
      SAN: stat(mainValue(d.san), d.san?.max ?? mainValue(d.san)), 幸運: stat(mainValue(d.luck)) },
    damageBonus: d.damageBonus?.value ?? d.damageBonus?.override ?? d.damageBonus?.base,
    idea: mainValue(d.idea), knowledge: mainValue(d.knowledge), move: mainValue(d.mov), build: mainValue(d.build),
    skills: list(data.skills).filter(row => row?.name).map(row => ({
      name: row.specialty ? `${row.name}（${row.specialty}）` : row.name, base: mainValue(row.base),
      category: charashSkillCategories[row.category] ?? categories.find(label => string(row.category).includes(label)) ?? 'その他',
      value: row.value, occupation: row.occupation, interest: row.interest, growth: row.growth, other: row.other,
    })),
    weapons: list(data.weapons).map(charashWeapon),
    possessions: [...charashItems(raw.profile || {}).map(row => ({ ...row, scope: 'profile' })), ...list(data.items).map(charashItem)],
    background: [view.background, ...histories].filter(Boolean).join('\n\n'),
    money: Object.entries({ livingStandard: '生活水準', cash: '現金', assets: '資産', spending: '支出' })
      .flatMap(([key, label]) => {
        const data = economy[key];
        const value = string(data?.value ?? data?.override ?? data?.base ?? data);
        return value ? [label + '：' + value] : [];
      }).join('\n'),
  });
}

function extraCharashGear(raw, game) {
  return {
    weapons: list(game.weapons).filter(row => row?.name).map(row => ({ ...charashWeapon(row), skill: row.skill?.name })),
    items: [...charashItems(raw.profile || {}), ...list(game.items).map(charashItem)],
  };
}

function fromCharashGaia(raw, game, view) {
  const level = game.resonance?.level;
  const origin = list(game.skills).find(row => row?.id === 'origin_gc' || row?.marker === 'origin');
  const emotion = game.resonance?.emotions || {};
  return normalize({
    ...view, system: 'gaiacare',
    abilities: Object.fromEntries(Object.keys(emoAbilities).map(key => [key, mainValue(game.abilities?.[key])])),
    status: { HP: stat(mainValue(game.derived?.hp)), MP: stat(mainValue(game.derived?.mp)), オリジン: stat(number(origin?.level) ?? mainValue(level)) },
    gaiacare: {
      species: game.species, origin: game.origin, permanent: level?.permanent,
      abilityBonus: game.points?.ability?.bonus, skillBonus: game.points?.skill?.bonus,
      surface: emotion.surface, hidden: emotion.hidden, roots: emotion.roots,
      ...extraCharashGear(raw, game),
      talents: list(game.skills).filter(row => row?.name).map(row => ({
        name: row.name, specialty: row.specialty, level: row.level, ability: row.ability, target: row.value, fused: row.fused ? '1' : '',
      })),
      echoes: list(game.echoes).filter(row => row?.scenario).map(row => ({ name: row.scenario, emotion: row.emotion, consumed: row.consumed ? '1' : '' })),
    },
  });
}

function fromCharashLost(raw, game, view) {
  return normalize({
    ...view, system: '10_st',
    '10_st': {
      explodeName: game.explode?.name, explodeAbility: game.explode?.ability, demonName: game.demon?.name,
      demonNature: game.demon?.nature, demonLayer: game.demon?.layer, demonAppearance: game.demon?.appearance,
      ...extraCharashGear(raw, game),
    },
  });
}

export function fromCharashSheets(raw, url = '') {
  if (raw?.format !== 'charash-character' || raw.formatVersion !== 1) throw new Error('キャラッシュ形式のJSON v1を指定してください。');
  return charashSystems.flatMap(system => {
    const game = Object.hasOwn(raw.systems ?? {}, system) && raw.systems[system];
    if (!game || typeof game !== 'object' || Array.isArray(game)) return [];
    const view = charashProfile(raw, game, url, system);
    if (system === 'emoklore') return [fromCharashEmoklore(raw, game, view)];
    if (system === 'gaiacare') return [fromCharashGaia(raw, game, view)];
    if (system === '10_st') return [fromCharashLost(raw, game, view)];
    return [fromCharashCoc(raw, game, view, system === 'coc7' ? 7 : 6)];
  });
}

export function fromCharash(raw, url = '', system = 'emoklore') {
  const sheets = fromCharashSheets(raw, url);
  const sheet = sheets.find(row => (row.system === 'coc' ? 'coc' + row.edition : row.system) === system);
  if (!sheet) throw new Error('キャラッシュの指定したゲームシステムのシートを取得できませんでした。');
  return sheet;
}

export function charashToken(url) {
  const href = webUrl(url);
  if (!href) return '';
  const parsed = new URL(href);
  return parsed.hostname === 'charash.jp' ? parsed.pathname.match(/^\/view\/([\w-]{4,80})(?:\/(?:emoklore|gaiacare|coc6|coc7|10_st))?\/?$/)?.[1] || '' : '';
}

function toCharashEmoklore(sheet) {
  const game = sheet.emoklore;
  const vitals = emoVitals(sheet.abilities);
  const level = int(sheet.status.共鳴.value ?? 1);
  const emo = {
    abilities: Object.fromEntries(Object.entries(sheet.abilities).filter(([, value]) => value != null).map(([key, value]) => [key, { base: int(value) }])),
    derived: Object.fromEntries(['HP', 'MP'].filter(key => sheet.status[key].max != null || sheet.status[key].value != null).map(key => {
      const max = int(sheet.status[key].max ?? sheet.status[key].value);
      return [key.toLowerCase(), { base: vitals[key] ?? max, override: max === vitals[key] ? null : max, value: max }];
    })),
    points: { ability: { bonus: game.abilityBonus }, skill: { bonus: game.skillBonus } },
    resonance: { level: { acquired: Math.max(0, level - game.permanent), permanent: game.permanent }, emotions: game.emotions },
    echoes: game.echoes, palette: sheet.palette,
    skills: sheet.skills.filter(row => row.level > 0 || row.specialty || !row.id).map(row => ({
      id: row.id, name: row.name, specialty: row.specialty, marker: row.marker, level: row.level,
      ability: row.ability || null, abilityAuto: row.abilityAuto,
    })),
    items: sheet.possessions.filter(row => row.scope !== 'profile').map(toCharashItem),
    weapons: sheet.weapons.map(row => ({ ...toCharashItem(row),
      skill: row.value ? { id: sheet.skills.find(skill => skill.name === row.value)?.id ?? null, name: row.value } : null, damage: row.damage, range: row.range,
      attacks: row.attacks, ammo: row.ammo, malfunction: row.malfunction, durability: row.hp })),
  };
  return emo;
}

function toCharashCoc(sheet, original) {
  const edition = sheet.edition;
  const catalog = charashCocSkills[edition];
  const ids = charashSkillIds[edition];
  const seven = edition === 7;
  const scores = sheet.abilities;
  const derived = {};
  const fixed = value => ({ base: value, override: value, value });
  const hp = sheet.status.HP.max ?? sheet.status.HP.value;
  const mp = sheet.status.MP.max ?? sheet.status.MP.value;
  const luck = sheet.status.幸運.value ?? sheet.status.幸運.max;
  const san = sheet.status.SAN.value;
  if (hp != null) derived.hp = fixed(hp);
  if (mp != null) derived.mp = fixed(mp);
  if (luck != null) derived.luck = seven ? { value: luck } : fixed(luck);
  if (sheet.damageBonus) derived.damageBonus = fixed(sheet.damageBonus);
  if (seven && sheet.build != null) derived.build = fixed(sheet.build);
  if (seven && sheet.move != null) derived.mov = { value: sheet.move };
  if (!seven && sheet.idea != null) derived.idea = fixed(sheet.idea);
  if (!seven && sheet.knowledge != null) derived.knowledge = fixed(sheet.knowledge);
  if (san != null) {
    const start = (scores.POW ?? 0) * (seven ? 1 : 5);
    derived.san = { start, bonus: san - start, value: san };
    if (sheet.status.SAN.max != null) derived.san.max = sheet.status.SAN.max;
  }
  const skillRefs = new Map();
  const skills = sheet.skills.map(row => {
    const [label, specialty] = nameParts(row.name);
    const key = skillKey(label);
    const alias = skillAliases.get(key);
    const id = ids.get(key) ?? (Object.hasOwn(catalog, alias) ? alias : null);
    const name = id ? catalog[id] : row.name;
    const { base, occupation, interest, growth, other } = allocateSkill(row);
    const category = Object.keys(charashSkillCategories).find(key => charashSkillCategories[key] === row.category);
    skillRefs.set(skillKey(row.name), { id, name: id && specialty ? `${name}（${specialty}）` : name });
    return { id, name, specialty: id ? specialty : '', ...(category ? { category } : {}), base: { auto: false, value: base },
      occupation, interest, growth, other, value: row.value ?? base + occupation + interest + growth + other };
  });
  return {
    abilities: Object.fromEntries(abilities.filter(key => scores[key] != null).map(key => {
      const value = scores[key];
      const base = number(original?.abilities?.[key]?.base) ?? value;
      const ageBonus = number(original?.abilities?.[key]?.ageBonus) ?? 0;
      return [key, { base, ageBonus, otherBonus: value - base - ageBonus, value }];
    })),
    derived, skills, palette: sheet.palette,
    items: sheet.possessions.filter(row => row.scope !== 'profile').map(toCharashItem),
    weapons: sheet.weapons.map(row => {
      const rate = /^\s*\d+(?:\.\d+)?\s*[%％]?\s*$/u.test(row.value);
      return { name: row.name, note: [row.detail, rate ? `成功率：${row.value}` : ''].filter(Boolean).join('\n'),
        skill: row.value && !rate ? skillRefs.get(skillKey(row.value)) ?? { id: null, name: row.value } : null,
        damage: row.damage, range: row.range, attacks: row.attacks, ammo: row.ammo, malfunction: row.malfunction, durability: row.hp };
    }),
  };
}

export function toCharash(sheet, includeMemo = false, update = false) {
  const coc = sheet.system === 'coc';
  const system = coc ? `coc${sheet.edition}` : 'emoklore';
  const token = update ? charashToken(sheet.source.url) : '';
  const profile = {
    name: sheet.name, nameKana: sheet.reading, occupation: sheet.occupation, age: { value: sheet.age, auto: false },
    gender: sheet.sex, origin: sheet.birthplace, height: sheet.height, weight: sheet.weight,
    hairColor: sheet.hair, eyeColor: sheet.eyes, tags: sheet.tags, lost: sheet.state === 'lost',
  };
  const commonItems = sheet.possessions.filter(row => row.scope === 'profile');
  const itemsKey = coc ? 'belongings' : 'items';
  if (commonItems.length || (token && list(sheet.source.original?.profile?.[itemsKey]).length && !coc)) {
    profile[itemsKey] = commonItems.map(toCharashItem);
  }
  if (includeMemo && sheet.background) profile.background = sheet.background;
  const original = sheet.source.original?.systems?.[system];
  const data = coc ? toCharashCoc(sheet, original) : toCharashEmoklore(sheet);
  if (coc && token) {
    for (const key of ['items', 'weapons']) {
      if (!data[key].length && !list(original?.[key]).length) delete data[key];
    }
  }
  if (includeMemo && sheet.memo && !token) data.systemMemos = [{ title: '探索者アーカイブ', body: sheet.memo }];
  return {
    format: 'charash-character', formatVersion: 1, profile, systems: { [system]: data },
    ...(token ? { charash: { sourceToken: token } } : {}),
  };
}

function fromSgRelations(row) {
  return { ...readFields(row, sgRelationsFields), emotion: sgEmotions[row?.direction]?.[Number(row?.emotion)] || '' };
}

function sgSkillId(value) {
  const cell = string(value).match(/^skills\.row(\d+)\.name(\d+)$/);
  const id = cell && shinobiId(Number(cell[1]), Number(cell[2]));
  return id && cellId(id) ? id : '';
}

export function fromShinobi(raw, url = '') {
  if (!raw?.base || typeof raw.base.name !== 'string' || !raw.skills || !Array.isArray(raw.ninpou)) throw new Error('キャラクターシート倉庫のシノビガミ用シートを指定してください。');
  const s = raw.skills;
  const damaged = shinobiCategories.flatMap((_, i) => checkedZero(s.damage?.[`check${i}`]) ? [i] : []);
  const game = {
    ...readFields(raw.base, sgBaseFields), ...readFields(raw.scenario, sgScenarioFields),
    clan: sgClans[raw.base.upperstyle] || (raw.base.upperstyle === 'a' ? sgClans.af : raw.base.upperstyle),
    learned: [...list(raw.learned), ...list(raw.secret?.hiddenSkills ?? raw.hiddenSkills).map(row => ({ ...row, hiddenSkill: true }))].flatMap(row => {
      const id = sgSkillId(row?.id);
      if (!id) return [];
      const [y, x] = cellCoords(id);
      return [{ id, hidden: enabled(row.hiddenSkill), disabled: !damaged.includes(x) && checkedZero(s[`row${y}`]?.[`check${x}`]) }];
    }),
    damaged,
    gaps: [...'abcde'].flatMap((key, i) => enabled(s[key]) ? [i] : []),
    wrapGap: enabled(s.f), wrapColumns: checkedZero(s.outColumn), wrapRows: checkedZero(s.outRow),
    ninpo: list(raw.ninpou).map(row => ({ ...readFields(row, sgNinpoFields), hidden: enabled(row?.secret) ? '1' : '' })),
    ougi: list(raw.secret?.specialEffect).map(row => readFields(row, sgOugiFields)),
    backgrounds: list(raw.background).map(row => readFields(row, sgBackgroundFields)),
    relations: list(raw.personalities).map(fromSgRelations),
    tools: Array.isArray(raw.secret?.item) ? raw.secret.item.map(row => readFields(row, sgToolsFields)) : undefined,
  };
  return normalize({
    system: 'shinobigami', name: raw.base.name, reading: raw.base.nameKana, age: raw.base.age, sex: raw.base.sex,
    memo: raw.base.memo, privateMemo: raw.secret?.scenario?.secret, shinobigami: game,
    source: { kind: 'shinobi', url, original: raw },
  });
}

export function toShinobi(sheet, includeMemo = false, includeSecrets = false) {
  const game = sheet.shinobigami;
  const clan = Object.entries(sgClans).find(([, label]) => label === game.clan)?.[0] || '';
  const base = { ...writeFields(game, sgBaseFields), name: sheet.name, nameKana: sheet.reading, age: sheet.age, sex: sheet.sex,
    upperstyle: clan, memo: sharedMemo(sheet, includeMemo),
    substyle: game.subclan || (clan ? '' : game.clan) };
  const skills = {
    ...Object.fromEntries([...'abcde'].map((key, i) => [key, game.gaps.includes(i) ? '1' : null])),
    f: game.wrapGap ? '1' : null, outColumn: game.wrapColumns ? '0' : null, outRow: game.wrapRows ? '0' : null,
    damage: Object.fromEntries(shinobiCategories.map((_, i) => [`check${i}`, game.damaged.includes(i) ? '0' : null])),
  };
  const allowedSkills = game.learned.filter(row => includeSecrets || !row.hidden);
  for (const row of allowedSkills.filter(row => row.disabled)) {
    const [y, x] = cellCoords(row.id);
    skills[`row${y}`] ??= {};
    skills[`row${y}`][`check${x}`] = '0';
  }
  const out = {
    base, scenario: writeFields(game, sgScenarioFields), skills,
    learned: allowedSkills.map(row => {
      const [y, x] = cellCoords(row.id);
      return { id: `skills.row${y}.name${x}`, hiddenSkill: row.hidden ? '1' : null };
    }),
    ninpou: game.ninpo.filter(row => includeSecrets || !enabled(row.hidden)).map(row => ({
      ...writeFields(row, sgNinpoFields), secret: enabled(row.hidden) ? '1' : null,
    })),
    background: game.backgrounds.map(row => writeFields(row, sgBackgroundFields)),
    personalities: game.relations.map(row => {
      const op = Object.entries(sgEmotions).find(([, data]) => data.includes(row.emotion) && row.emotion);
      return { ...writeFields(row, sgRelationsFields), direction: op?.[0] || '1', emotion: op ? String(op[1].indexOf(row.emotion)) : '0' };
    }),
  };
  if (includeSecrets) out.secret = {
    scenario: { secret: sheet.privateMemo }, specialEffect: game.ougi.map(row => writeFields(row, sgOugiFields)),
    item: game.tools.map(row => writeFields(row, sgToolsFields)),
  };
  return out;
}

function fromEmoPiece(raw) {
  const d = raw.data;
  const draft = blank('emoklore');
  const ability = label => Object.keys(emoAbilities).find(key => string(label).includes(emoAbilities[key]));
  for (const row of list(d.params)) {
    const key = ability(row?.label);
    if (key) draft.abilities[key] = number(row.value);
  }
  const byName = new Map(emoSkillDefaults().map(row => [row.name, row]));
  const skills = [];
  const palette = [];
  for (const line of string(d.commands).split(/\r?\n/u)) {
    if (!line.trim()) continue;
    if (/^\s*\(?\{共鳴\}|^\s*\d*DM<=.*共鳴/u.test(line)) continue;
    const roll = line.match(/^\s*(\d*)DM<=(-?\d+)\s+(.+)$/iu);
    const da = roll ? null : line.match(/^\s*(B|\d+)DA(\d+)\s+(.+)$/iu);
    if (!roll && !da) { palette.push(line); continue; }
    const [, dice, value, label] = roll || da;
    const [name, specialty = ''] = label.replace(/^[〈【〖]|[〉】〗]$/gu, '').replace(/^[＊*★∞]/u, '').split(/[：:]/u);
    const known = byName.get(name.trim());
    const level = dice === 'B' ? 1 : Number(dice || 1);
    const row = { ...(known || { marker: dice === 'B' ? 'base' : 'custom' }), name: name.trim(), specialty, level, target: null };
    const target = roll ? Number(value) : Number(value) + (dice === 'B' ? 0 : level);
    if (emoTarget(row, draft.abilities) !== target) row.target = target;
    skills.push(row);
  }
  for (const row of list(d.status)) {
    const label = string(row?.label).startsWith('共鳴') ? '共鳴' : string(row?.label).toUpperCase();
    if (Object.hasOwn(draft.status, label)) draft.status[label] = stat(row.value, row.max);
  }
  const id = charashToken(d.externalUrl);
  return normalize({ ...draft, name: d.name, skills: skills.length ? skills : draft.skills, memo: d.memo, palette: palette.join('\n'),
    source: { kind: id ? 'charash' : 'ccfolia', url: d.externalUrl, original: raw } });
}

function fromShinobiPiece(raw) {
  const d = raw.data;
  const draft = blank('shinobigami');
  const statuses = new Map(list(d.status).map(row => [string(row?.label), row]));
  const damaged = shinobiCategories.flatMap((category, index) => number(statuses.get(category)?.value) === 0 ? [index] : []);
  for (const label of Object.keys(draft.status)) {
    const row = statuses.get(label);
    if (row) draft.status[label] = stat(row.value, row.max);
  }
  if (!statuses.has('プロット') && number(d.initiative) != null) draft.status.プロット.value = number(d.initiative);
  const palette = string(d.commands).split(/\r?\n/u).filter(Boolean);
  const learned = shinobiMatrix.flatMap((row, y) => row.flatMap((name, x) =>
    palette.some(line => /^(?:SG|2D6)>=5\b/i.test(line) && line.includes(name)) ? [{ id: shinobiId(y, x), hidden: false }] : []));
  return normalize({ ...draft, name: d.name, memo: d.memo, palette: palette.join('\n'), shinobigami: { ...draft.shinobigami, damaged, learned },
    source: { kind: 'ccfolia', url: d.externalUrl, original: raw } });
}

export function parseGamePiece(raw, fallback) {
  const commands = string(raw.data.commands);
  const url = string(raw.data.externalUrl);
  const status = list(raw.data.status);
  if (/(?:^|\n)[\s\d{}共鳴]*DM<=|(?:^|\n)\s*(?:B|\d+)DA\d/i.test(commands)
      || status.some(row => string(row?.label).startsWith('共鳴')) || /emoklore\.charasheet\.jp|^https:\/\/charash\.jp\/view\/.+\/emoklore\/?$/.test(url)) return fromEmoPiece(raw);
  if (/(?:^|\n)\s*\d*SG(?:[@#>=]|\s|$)/i.test(commands)
      || status.some(row => shinobiCategories.includes(row?.label)) || /character-sheets\.appspot\.com\/shinobigami\//.test(url)) return fromShinobiPiece(raw);
  if (/(?:^|\n)\s*CCB?<=/i.test(commands) || status.some(row => row?.label === 'SAN')) return null;
  if (fallback === 'emoklore') return fromEmoPiece(raw);
  if (fallback === 'shinobigami') return fromShinobiPiece(raw);
  return null;
}
