import { extraGames } from './game-rules.mjs';
import { blank, list, normalize, number, sharedMemo, string } from './model.mjs';

const fields = (raw, mapping) => Object.fromEntries(Object.entries(mapping).map(([key, field]) => [key, raw?.[field]]));
const checked = value => value === true || value === 1 || value === '1' ? '1' : '';
const valuePair = (value, max = value) => ({ value: number(value), max: number(max) });
const addIfAny = (...values) => values.some(value => number(value) != null)
  ? values.reduce((sum, value) => sum + (number(value) ?? 0), 0) : null;
const filterNotes = (...values) => values.filter(value => string(value).trim()).join('\n');
const cellId = value => /^skills\.row(?:[0-9]|10)\.name[0-5]$/.test(string(value));
const displayCell = id => {
  const [, row, column] = id.match(/^skills\.row(\d+)\.name(\d+)$/);
  return `特技表 ${Number(column) + 1}列 ${Number(row) + 2}`;
};
const dxBase = { body: 'body', sense: 'sense', mind: 'mind', social: 'society' };
const dxFixedSkills = {
  hak: ['白兵', 'body'], kai: ['回避', 'body'], sha: ['射撃', 'sense'], tik: ['知覚', 'sense'],
  rc: ['RC', 'mind'], isi: ['意志', 'mind'], kou: ['交渉', 'social'], tyo: ['調達', 'social'],
};
const dxSpecialties = ['運転', '芸術', '知識', '情報'];
const powerFields = { name: 'name', level: 'level', timing: 'timing', skill: 'type', difficulty: 'judge', target: 'target', range: 'range', cost: 'cost', limit: 'limit', effect: 'notes' };
const weaponFields = { name: 'name', type: 'type', skill: 'skill', value: 'judge', attack: 'attack', guard: 'guard', range: 'range', detail: 'notes' };
const armourFields = { name: 'name', type: 'type', dodge: 'dodge', initiative: 'action', armour: 'armour', detail: 'notes' };
const itemFields = { name: 'name', count: 'count', standing: 'standing', exp: 'exp', effect: 'notes' };

export function isInsaneWarehouse(raw) {
  return !!(raw?.base && raw.hitpoint && raw.sanepoint && Array.isArray(raw.ability));
}

export function isDxWarehouse(raw) {
  return !!(raw?.base && raw.baseAbility && raw.subAbility && Array.isArray(raw.arts));
}

export function isDxYtsheet(raw) {
  return raw?.result === 'OK' && typeof raw.characterName === 'string' &&
    (Object.hasOwn(raw, 'sttTotalBody') || /\/dx3rd\//.test(string(raw.sheetURL)));
}

export function fromInsaneWarehouse(raw, url = '', names = {}) {
  if (!isInsaneWarehouse(raw)) throw new Error('公開されているインセインのシートを指定してください。');
  const { base, scenario } = raw;
  const talents = list(raw.learned).filter(row => cellId(row?.id) || string(row?.name).trim()).map(row => ({
    name: row.name || names[row.id] || displayCell(row.id),
    cell: cellId(row.id) ? row.id : '', target: row.target || '5', group: row.group, hidden: checked(row.hiddenSkill),
  }));
  const gaps = Object.fromEntries([...'abcdef'].map(key => [key, checked(raw.skills?.[key])]));
  return normalize({
    system: 'insane', name: base.name, reading: base.nameKana, age: base.age, sex: base.sex, occupation: base.cover, memo: base.memo,
    status: { 生命力: raw.hitpoint, 正気度: raw.sanepoint },
    privateMemo: raw.secret?.scenario?.secret ?? scenario?.secret,
    insane: {
      player: base.player, version: checked(raw.basicformat) ? '基本ルールブック' : '新書版',
      curiosity: base.curiosity, fear: names[base.nightmare] || base.nightmare, exp: base.exp,
      personality: filterNotes(base.character?.name, ...[base.character1, base.character2, base.character3].map(row => row?.name)),
      ...fields(scenario, { scenarioName: 'name', gm: 'gamemaster', date: 'datetime', pc: 'pcno', mission: 'mission', introduction: 'handout' }),
      talents, gaps,
      powers: list(raw.ability).map(row => fields(row, { name: 'name', type: 'type', skill: 'targetSkill', effect: 'effect', page: 'page' })),
      items: [...list(raw.item), ...list(raw.prop).map(row => ({ name: row.name, effect: row.memo }))],
      relationships: list(raw.personalities).map(row => ({ name: row.name, emotion: row.emotion, location: row.place, secret: checked(row.secret) })),
      madness: [...list(raw.insane), ...list(raw.secret?.insane)].map(row => ({
        name: row.name, trigger: row.trigger, effect: row.explain, revealed: checked(row.actualized),
      })),
    },
    source: { kind: 'insane', url, original: raw },
  });
}

export function fromDxWarehouse(raw, url = '') {
  if (!isDxWarehouse(raw)) throw new Error('公開されているダブルクロス The 3rd Editionのシートを指定してください。');
  const { base, baseAbility, subAbility, lifepath = {} } = raw;
  const talents = Object.entries(dxFixedSkills).flatMap(([id, [name, ability]]) => {
    const entry = raw.skills?.[id];
    return entry ? [{ name, ability, value: addIfAny(entry.A, entry.D) }] : [];
  });
  for (const row of list(raw.skills?.B)) {
    for (const [i, group] of dxSpecialties.entries()) {
      const index = i + 1;
      if (row['name' + index]) talents.push({ name: group + '：' + row['name' + index], ability: Object.keys(dxBase)[i],
        value: addIfAny(row['lv' + index], row['dlv' + index]) });
    }
  }
  const combos = list(raw.combo).map(row => ({
    name: row.name, ...fields(row.under100, { dice: 'dice', critical: 'critical', value: 'achieve', attack: 'attack', skill: 'skill', cost: 'cost' }),
    effect: filterNotes(row.under100?.notes, row.over100?.notes && '100%以上：' + row.over100.notes),
  }));
  return normalize({
    system: 'dx3', name: base.name, reading: base.nameKana, age: base.age, sex: base.sex, occupation: base.works, height: base.Height, weight: base.weight,
    memo: base.memo,
    abilities: Object.fromEntries(Object.entries(dxBase).map(([key, field]) => [key, baseAbility[field]?.total])),
    status: { HP: valuePair(subAbility.hp?.total), 侵蝕率: valuePair(subAbility.erotion?.total, null) },
    dx3: {
      codeName: base.codeName ?? base.codename ?? base.zodiac, player: base.player, works: base.works, cover: base.cover,
      syndrome1: base.syndromes?.primary?.syndrome, syndrome2: base.syndromes?.secondary?.syndrome, syndrome3: base.syndromes?.tertiary?.syndrome,
      exp: raw.exp?.total, initiative: subAbility.action?.total, move: subAbility.moveSen?.total, fullMove: subAbility.moveZen?.total,
      standing: subAbility.standing?.total, savings: subAbility.property?.total, baseErosion: subAbility.erotion?.total,
      origin: lifepath.origins?.name, experience: lifepath.experience?.name, encounter: lifepath.encounter?.name,
      awakening: lifepath.arousal?.name, impulse: lifepath.impulse?.name,
      talents, combos,
      powers: list(raw.arts).map(row => fields(row, powerFields)),
      relationships: list(raw.lois).map(row => ({
        ...fields(row, { name: 'name', type: 'type', positive: 'Pfeel', negative: 'Nfeel', detail: 'txt' }),
        expressed: checked(row.Pemotion) ? 'P' : checked(row.Nemotion) ? 'N' : '', titus: checked(row.titus),
      })),
      memories: list(raw.memory).map(row => fields(row, { name: 'name', emotion: 'feel', detail: 'txt' })),
      weapons: list(raw.weapons).map(row => fields(row, weaponFields)), armour: list(raw.armours).map(row => fields(row, armourFields)),
      items: list(raw.items).map(row => fields(row, itemFields)),
    },
    source: { kind: 'dx3', url, original: raw },
  });
}

const hokanjoSkills = [
  ['白兵', 'body'], ['回避', 'body'], ['運転', 'body'], ['射撃', 'sense'], ['知覚', 'sense'], ['芸術', 'sense'],
  ['RC', 'mind'], ['意志', 'mind'], ['知識', 'mind'], ['交渉', 'social'], ['調達', 'social'], ['情報', 'social'],
];

export function fromDxHokanjo(raw, url = '') {
  if (raw.game !== 'dx3' || !Object.hasOwn(raw, 'pc_name')) throw new Error('ダブルクロス The 3rd Editionのシートを指定してください。');
  const columns = (prefix, keys) => list(raw[prefix + '_name']).map((name, index) => ({
    name, ...Object.fromEntries(Object.entries(keys).map(([key, suffix]) => [key, list(raw[prefix + '_' + suffix])[index]])),
  }));
  const rollModifier = value => number(string(value).match(/r\s*([+-]\s*\d+)$/i)?.[1]?.replace(/\s/g, ''));
  const talents = hokanjoSkills.map(([label, ability], i) => {
    const specialty = dxSpecialties.includes(label) ? string(list(raw.skill_memo)[i]) : '';
    const value = addIfAny(list(raw.skill_tokugi)[i], list(raw.skill_extra)[i], list(raw.skill_sonota)[i]);
    return { name: specialty ? label + '：' + specialty : label, ability, value: rollModifier(list(raw.skill_total)[i]) ?? value };
  });
  const powers = { level: 'lv', timing: 'timing', skill: 'hantei', target: 'taisho', range: 'range', cost: 'cost', page: 'page', effect: 'memo' };
  return normalize({
    system: 'dx3', ...fields(raw, { name: 'pc_name', age: 'age', sex: 'sex', height: 'pc_height', weight: 'pc_weight', occupation: 'works_name' }),
    memo: raw.pc_making_memo, background: raw.message, tags: string(raw.pc_tags).split(/[\s、,]+/),
    abilities: { body: raw.NP1, sense: raw.NP2, mind: raw.NP3, social: raw.NP4 },
    status: { HP: valuePair(raw.NP5), 侵蝕率: valuePair(raw.NP6, null) },
    dx3: {
      ...fields(raw, { codeName: 'pc_codename', works: 'works_name', cover: 'cover_name', syndrome1: 'class1_name', syndrome2: 'class2_name',
        syndrome3: 'class3_name', initiative: 'NP7', move: 'NP8', baseErosion: 'NP6', savings: 'money', standing: 'money_point',
        exp: 'exp_his_sum', origin: 'shutuji_name', experience: 'keiken_name', encounter: 'kaikou_name', awakening: 'birth_name', impulse: 'think_name' }),
      talents, powers: [...columns('effect', powers), ...columns('easyeffect', powers)],
      relationships: columns('roice', { type: 'type', positive: 'pos', negative: 'neg', detail: 'memo' }),
      weapons: columns('arms', { value: 'hit', attack: 'power', guard: 'guard_level', range: 'range', detail: 'sonota' }),
      armour: [...columns('armer', { armour: 'def', dodge: 'dodge', initiative: 'move', detail: 'sonota' }),
        ...columns('armer2', { armour: 'def', dodge: 'dodge', initiative: 'move', detail: 'sonota' })],
      items: columns('item', { count: 'num', standing: 'tanka', effect: 'memo' }),
    },
    source: { kind: 'hokanjo', url, original: raw },
  });
}

export function fromDxYtsheet(raw, url = '') {
  if (!isDxYtsheet(raw)) throw new Error('公開されているゆとシートⅡのダブルクロスのシートを指定してください。');
  const rows = (prefix, mapping) => Object.keys(raw)
    .flatMap(key => {
      const index = key.slice(prefix.length, -4);
      return key.startsWith(prefix) && key.endsWith('Name') && /^\d+$/.test(index) && raw[key] ? [index] : [];
    }).sort((a, b) => Number(a) - Number(b))
    .map(index => ({ name: raw[prefix + index + 'Name'],
      ...Object.fromEntries(Object.entries(mapping).map(([field, key]) => [field, raw[prefix + index + key]])) }));
  const talents = [
    ['Melee', '白兵', 'body'], ['Dodge', '回避', 'body'], ['Ranged', '射撃', 'sense'], ['Percept', '知覚', 'sense'],
    ['RC', 'RC', 'mind'], ['Will', '意志', 'mind'], ['Negotiate', '交渉', 'social'], ['Procure', '調達', 'social'],
  ].map(([key, name, ability]) => ({ name, ability, value: raw['skillTotal' + key] ?? raw['skill' + key] }));
  for (const [index, key] of ['Ride', 'Art', 'Know', 'Info'].entries()) {
    for (const field of Object.keys(raw).filter(name => new RegExp(`^skill${key}\\d+Name$`).test(name))) {
      if (!raw[field]) continue;
      const suffix = field.slice(5, -4);
      talents.push({ name: dxSpecialties[index] + '：' + raw[field], ability: Object.keys(dxBase)[index],
        value: raw['skillTotal' + suffix] ?? raw['skill' + suffix] });
    }
  }
  const combos = rows('combo', { skill: 'Skill', cost: 'Encroach', effect: 'Note' });
  return normalize({
    system: 'dx3', ...fields(raw, { name: 'characterName', reading: 'characterNameRuby', sex: 'gender', occupation: 'works',
      age: 'age', height: 'height', weight: 'weight', memo: 'freeNote', background: 'freeHistory', portrait: 'imageURL' }),
    abilities: { body: raw.sttTotalBody, sense: raw.sttTotalSense, mind: raw.sttTotalMind, social: raw.sttTotalSocial },
    status: { HP: valuePair(raw.maxHpTotal), 侵蝕率: valuePair(raw.baseEncroach, null), ロイス: valuePair(raw.loisHave, raw.loisMax) },
    dx3: {
      ...fields(raw, { codeName: 'aka', player: 'playerName', works: 'works', cover: 'cover', syndrome1: 'syndrome1', syndrome2: 'syndrome2',
        syndrome3: 'syndrome3', exp: 'expTotal', initiative: 'initiativeTotal', move: 'moveTotal', fullMove: 'dashTotal',
        standing: 'stockTotal', savings: 'savingTotal', baseErosion: 'baseEncroach', origin: 'lifepathOrigin',
        experience: 'lifepathExperience', encounter: 'lifepathEncounter', awakening: 'lifepathAwaken', impulse: 'lifepathImpulse' }),
      talents, combos,
      powers: rows('effect', { level: 'Lv', timing: 'Timing', skill: 'Skill', difficulty: 'Dfclty', target: 'Target',
        range: 'Range', cost: 'Encroach', limit: 'Restrict', effect: 'Note' }),
      relationships: rows('lois', { type: 'Relation', positive: 'EmoPosi', negative: 'EmoNega', detail: 'Note' }),
      memories: rows('memory', { emotion: 'Emotion', detail: 'Note' }),
      weapons: rows('weapon', { type: 'Type', skill: 'Skill', value: 'Acc', attack: 'Atk', guard: 'Guard', range: 'Range', detail: 'Note' }),
      armour: rows('armor', { type: 'Type', dodge: 'Dodge', initiative: 'Initiative', armour: 'Def', detail: 'Note' }),
      items: rows('item', { count: 'Quantity', standing: 'Stock', exp: 'Exp', effect: 'Note' }),
    },
    source: { kind: 'ytsheet', url: url || raw.sheetURL, original: raw },
  });
}

const reverse = (raw, mapping) => Object.fromEntries(Object.entries(mapping).map(([key, field]) => [field, raw[key]]));

export function toExtraWarehouse(sheet, includeMemo = false) {
  if (sheet.system === 'insane') {
    const data = sheet.insane;
    return {
      base: { player: data.player, name: sheet.name, nameKana: sheet.reading, age: sheet.age, sex: sheet.sex,
        cover: sheet.occupation, exp: data.exp, curiosity: data.curiosity, nightmare: data.fear, memo: sharedMemo(sheet, includeMemo) },
      basicformat: data.version === '新書版' ? null : '1',
      hitpoint: sheet.status.生命力, sanepoint: sheet.status.正気度,
      scenario: reverse(data, { scenarioName: 'name', gm: 'gamemaster', date: 'datetime', pc: 'pcno', mission: 'mission', introduction: 'handout' }),
      learned: data.talents.filter(row => row.hidden !== '1').map(row => ({ id: row.cell, name: row.name, group: row.group, target: row.target })),
      skills: data.gaps,
      ability: data.powers.map(row => reverse(row, { name: 'name', type: 'type', skill: 'targetSkill', effect: 'effect', page: 'page' })),
      item: data.items, personalities: data.relationships.map(row => ({ name: row.name, emotion: row.emotion, place: row.location })),
    };
  }
  const data = sheet.dx3;
  const skills = { B: [] };
  for (const row of data.talents) {
    const fixed = Object.entries(dxFixedSkills).find(([, [label]]) => label === row.name);
    if (fixed) {
      skills[fixed[0]] = { A: row.value };
      continue;
    }
    const index = Object.keys(dxBase).indexOf(row.ability);
    if (index >= 0) {
      const group = dxSpecialties[index];
      const name = row.name.startsWith(group + '：') ? row.name.slice(group.length + 1) : row.name;
      skills.B.push({ ['name' + (index + 1)]: name, ['lv' + (index + 1)]: row.value });
    }
  }
  return {
    base: { name: sheet.name, nameKana: sheet.reading, sex: sheet.sex, age: sheet.age, Height: sheet.height, weight: sheet.weight,
      player: data.player, zodiac: data.codeName, works: data.works || sheet.occupation, cover: data.cover, memo: sharedMemo(sheet, includeMemo),
      syndromes: Object.fromEntries(['primary', 'secondary', 'tertiary'].map((key, index) => [key, { syndrome: data['syndrome' + (index + 1)] }])) },
    baseAbility: Object.fromEntries(Object.entries(dxBase).map(([key, field]) => [field, { total: sheet.abilities[key], free: sheet.abilities[key] }])),
    subAbility: {
      hp: { total: sheet.status.HP.max ?? sheet.status.HP.value }, erotion: { total: data.baseErosion || sheet.status.侵蝕率.value },
      action: { total: data.initiative }, moveSen: { total: data.move }, moveZen: { total: data.fullMove },
      standing: { total: data.standing }, property: { total: data.savings },
    },
    exp: { total: data.exp },
    skills, arts: data.powers.map(row => reverse(row, powerFields)),
    combo: data.combos.map(row => ({ name: row.name, under100: reverse(row, { dice: 'dice', critical: 'critical', value: 'achieve', attack: 'attack', skill: 'skill', cost: 'cost', effect: 'notes' }) })),
    lois: data.relationships.map(row => ({ ...reverse(row, { name: 'name', type: 'type', positive: 'Pfeel', negative: 'Nfeel', detail: 'txt', titus: 'titus' }),
      Pemotion: row.expressed === 'P' ? '1' : null, Nemotion: row.expressed === 'N' ? '1' : null })),
    memory: data.memories.map(row => reverse(row, { name: 'name', emotion: 'feel', detail: 'txt' })),
    lifepath: reverse(Object.fromEntries(['origin', 'experience', 'encounter', 'awakening', 'impulse'].map(key => [key, { name: data[key] }])),
      { origin: 'origins', experience: 'experience', encounter: 'encounter', awakening: 'arousal', impulse: 'impulse' }),
    weapons: data.weapons.map(row => reverse(row, weaponFields)), armours: data.armour.map(row => reverse(row, armourFields)),
    items: data.items.map(row => reverse(row, itemFields)),
  };
}

export function parseExtraPiece(raw, fallback) {
  const data = raw.data;
  const statuses = new Map(list(data.status).map(row => [row?.label, row]));
  const url = string(data.externalUrl);
  const commands = string(data.commands);
  const dx = statuses.has('侵蝕率') || /(?:^|\n)[^\n]*\)DX(?:[@+\-]|\s|$)|(?:^|\n)\d+DX(?:[@+\-0-9]|\s|$)/i.test(commands)
    || /\/dx3\/(?:edit|display)/.test(url);
  const insane = statuses.has('生命力') && statuses.has('正気度') || /\/insane\/(?:edit|display)/.test(url);
  const typed = dx ? 'dx3' : insane ? 'insane' : '';
  if (!typed && (/(?:^|\n)\s*CCB?<=/i.test(commands) || statuses.has('SAN'))) return null;
  if (!typed && !Object.hasOwn(extraGames, fallback)) return null;
  const system = typed || fallback;
  const sheet = blank(system);
  for (const key of Object.keys(sheet.status)) if (statuses.has(key)) sheet.status[key] = statuses.get(key);
  for (const [key, label] of Object.entries(extraGames[system].abilities)) {
    sheet.abilities[key] = list(data.params).find(row => row?.label === label)?.value;
  }
  if (system === 'dx3') sheet.dx3.initiative = data.initiative;
  else {
    if (!statuses.has('プロット')) sheet.status.プロット.value = data.initiative;
    sheet.insane.talents = commands.split(/\r?\n/).flatMap(line => {
      const match = line.match(/^2D6>=(\d+)\s+《([^》]+)》$/i);
      return match ? [{ name: match[2], target: match[1] }] : [];
    });
  }
  return normalize({ ...sheet, name: data.name, memo: data.memo, palette: commands,
    source: { kind: 'ccfolia', url, original: raw } });
}
