import { cellId, emoAbilities, emoMarkers, emoSkillDefaults, emoTarget, emoVitals, emotions, extraGames, gameNames, ruleName, shinobiBackgrounds, shinobiCategories, shinobiFields, shinobiMatrix, shinobiNinpo, shinobiOugi, shinobiRelations, shinobiScenario, shinobiTarget, shinobiTools } from './game-rules.mjs';

export const abilities = ['STR', 'CON', 'POW', 'DEX', 'APP', 'SIZ', 'INT', 'EDU'];
export const statusNames = ['HP', 'MP', 'SAN', '幸運'];
export const cocScoreLabels = { ...Object.fromEntries(abilities.map(key => [key, key])), HP: 'HP', MP: 'MP', SAN: '正気度', idea: 'IDE', luck: '幸運', knowledge: '知識' };
export const cocIacharaKeys = { ...Object.fromEntries(abilities.map(key => [key, key.toLowerCase()])), HP: 'hp', MP: 'mp', SAN: 'san', idea: 'ide', luck: 'luck', knowledge: 'know' };
export const categories = ['戦闘', '探索', '行動', '交渉', '知識', 'その他'];
export const sources = { local: 'ローカル作成', iachara: 'いあきゃら', hokanjo: 'キャラクター保管所', charaeno: 'Charaeno', charash: 'キャラッシュ', shinobi: 'キャラクターシート倉庫', insane: 'キャラクターシート倉庫', dx3: 'キャラクターシート倉庫', ytsheet: 'ゆとシートⅡ', ccfolia: 'ココフォリア' };
export const list = value => Array.isArray(value) ? value : [];
export const string = value => ['string', 'number'].includes(typeof value) ? String(value) : '';
export function number(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const input = string(value).normalize('NFKC').trim();
  return /^[-+]?\d+(?:\.\d+)?$/.test(input) && Number.isFinite(Number(input)) ? Number(input) : null;
}
export const webUrl = value => {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
};
export const imageUrl = value => /^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(string(value)) ? value : webUrl(value);
export const skillKey = value => string(value).normalize('NFKC').replace(/[\s／/]/g, '').replace(/\(\)$/, '').replace(/^(?:組み付[きく]|組みつき)$/, '組み付き').replace(/^こぶし(?:\(パンチ\))?$/, 'こぶし');
export const nameParts = name => string(name).match(/^(.*?)\s*[（(]([^()（）]*)[）)]$/u)?.slice(1) ?? [string(name), ''];

export function allocateSkill(skill, defaultBase = null) {
  const base = number(skill.base) ?? number(defaultBase) ?? 0;
  const occupation = number(skill.occupation) ?? 0;
  const interest = number(skill.interest) ?? 0;
  const growth = number(skill.growth) ?? 0;
  const other = number(skill.value) == null ? number(skill.other) ?? 0 : number(skill.value) - base - occupation - interest - growth;
  return { base, occupation, interest, growth, other };
}

export function statusFor(system) {
  if (Object.hasOwn(extraGames, system)) return extraGames[system].status;
  if (system === 'emoklore') return ['HP', 'MP', '共鳴'];
  if (system === 'shinobigami') return ['生命力', '追加生命力', 'プロット'];
  return statusNames;
}

export function cocDamage({ STR, SIZ }, edition) {
  if (STR == null || SIZ == null) return { damageBonus: '', build: null };
  const sum = STR + SIZ;
  if (edition === 6) {
    if (sum < 13) return { damageBonus: '-1D6', build: null };
    if (sum < 17) return { damageBonus: '-1D4', build: null };
    if (sum < 25) return { damageBonus: '0', build: null };
    if (sum < 33) return { damageBonus: '+1D4', build: null };
    return { damageBonus: `+${1 + Math.max(0, Math.floor((sum - 41) / 16) + 1)}D6`, build: null };
  }
  const steps = [[65, '-2', -2], [85, '-1', -1], [125, '0', 0], [165, '+1D4', 1], [205, '+1D6', 2]];
  const step = steps.find(([limit]) => sum < limit);
  if (step) return { damageBonus: step[1], build: step[2] };
  const extra = Math.floor((sum - 205) / 80);
  return { damageBonus: `+${2 + extra}D6`, build: 3 + extra };
}

export function cocMove({ STR, DEX, SIZ }) {
  if ([STR, DEX, SIZ].some(value => value == null)) return null;
  if (STR > SIZ && DEX > SIZ) return 9;
  if (STR < SIZ && DEX < SIZ) return 7;
  return 8;
}

export function rollCocBase(edition, random = Math.random) {
  const d6 = () => Math.floor(random() * 6) + 1;
  const twoDice = () => d6() + d6();
  const threeDice = () => twoDice() + d6();
  const seven = edition === 7;
  const rolled = Object.fromEntries(abilities.map(key => {
    if (key === 'SIZ' || key === 'INT' || seven && key === 'EDU') return [key, (twoDice() + 6) * (seven ? 5 : 1)];
    return [key, seven ? threeDice() * 5 : threeDice() + (key === 'EDU' ? 3 : 0)];
  }));
  if (seven) rolled.luck = threeDice() * 5;
  return rolled;
}

export function cocDerived({ CON, SIZ, POW, INT, EDU }, edition) {
  const six = edition === 6;
  return {
    HP: CON == null || SIZ == null ? null : six ? Math.ceil((CON + SIZ) / 2) : Math.floor((CON + SIZ) / 10),
    MP: POW == null ? null : six ? POW : Math.floor(POW / 5),
    SAN: POW == null ? null : POW * (six ? 5 : 1),
    idea: INT == null ? null : INT * (six ? 5 : 1),
    luck: !six || POW == null ? null : POW * 5,
    knowledge: EDU == null ? null : six ? Math.min(99, EDU * 5) : EDU,
  };
}

function adjusted(value, growth, temporary) {
  if (value == null && !growth && !temporary) return null;
  return (value ?? 0) + (growth ?? 0) + (temporary ?? 0);
}

export function cocFigures(sheet) {
  const { base: rolled, increase, temporary, remaining, fallback, moveBonus, damageOverride, sanMaximum } = sheet.coc;
  const effective = Object.fromEntries(abilities.map(key => [key, adjusted(rolled[key], increase[key], temporary[key])]));
  const derived = cocDerived(effective, sheet.edition);
  if (sheet.edition === 7) derived.luck = rolled.luck;
  for (const key of Object.keys(derived)) derived[key] ??= fallback[key];
  const base = { ...rolled, ...derived };
  const scores = { ...effective, ...Object.fromEntries(Object.keys(derived).map(key => [key, adjusted(base[key], increase[key], temporary[key])])) };
  const damage = cocDamage(effective, sheet.edition);
  const moveBase = sheet.edition === 7 ? cocMove(effective) : null;
  const mythos = sheet.skills.find(skill => skillKey(skill.name) === 'クトゥルフ神話');
  const sanLimit = sanMaximum ?? Math.max(0, 99 - (mythos?.value ?? 0));
  const status = {
    HP: { value: remaining.HP ?? scores.HP, max: scores.HP },
    MP: { value: remaining.MP ?? scores.MP, max: scores.MP },
    SAN: { value: remaining.SAN ?? scores.SAN, max: sanLimit },
    幸運: { value: remaining.luck ?? scores.luck, max: scores.luck },
  };
  return { base, scores, effective, status, moveBase,
    move: sheet.edition === 6 ? null : moveBase == null ? fallback.move ?? null : moveBase + (moveBonus ?? 0),
    build: sheet.edition === 7 ? damage.build ?? fallback.build ?? null : null,
    damageBonus: damageOverride || damage.damageBonus,
    sanityThreshold: status.SAN.value == null ? null : Math.floor(status.SAN.value * 4 / 5),
  };
}

function readCocScores(sheet, input) {
  const saved = input.coc;
  const keys = Object.keys(cocScoreLabels);
  const numbers = (values, names) => Object.fromEntries(names.map(key => [key, number(values?.[key])]));
  const data = sheet.coc = {
    base: numbers(saved?.base ?? sheet.abilities, [...abilities, 'luck']),
    increase: numbers(saved?.increase, keys), temporary: numbers(saved?.temporary, keys),
    remaining: numbers(saved?.remaining, ['HP', 'MP', 'SAN', 'luck']),
    fallback: numbers(saved?.fallback, ['HP', 'MP', 'SAN', 'idea', 'luck', 'knowledge', 'move', 'build']),
    moveBonus: sheet.edition === 7 ? number(saved?.moveBonus) : null,
    damageOverride: string(saved?.damageOverride), sanMaximum: number(saved?.sanMaximum),
  };
  if (!saved) {
    const original = sheet.source.kind === 'iachara' ? sheet.source.original?.abilities : null;
    const recover = (key, expected, derived, rolled = false) => {
      const row = original?.[cocIacharaKeys[key]];
      if (!row || typeof row !== 'object') return false;
      const increase = number(row.fixedDiff);
      const temporary = number(row.tmpFixedDiff);
      const base = number(row.value) ?? derived;
      if (key !== 'SAN' && adjusted(base, increase, temporary) !== expected) return false;
      if (rolled) data.base[key] = base;
      else if (derived == null && base != null) data.fallback[key] = base;
      data.increase[key] = increase;
      data.temporary[key] = temporary;
      return true;
    };
    for (const key of abilities) recover(key, sheet.abilities[key], null, true);
    const legacyLuck = sheet.status.幸運.max ?? sheet.status.幸運.value;
    if (sheet.edition === 7 && !recover('luck', legacyLuck, null, true)) data.base.luck = legacyLuck;
    const initial = cocFigures(sheet);
    const legacy = {
      HP: sheet.status.HP.max, MP: sheet.status.MP.max, idea: sheet.idea, knowledge: sheet.knowledge,
      ...(sheet.edition === 6 ? { luck: legacyLuck } : {}),
    };
    for (const [key, value] of Object.entries(legacy)) {
      const base = initial.base[key];
      if (recover(key, value, base) || value == null) continue;
      if (base == null) data.fallback[key] = value;
      else if (value !== base) data.increase[key] = value - base;
    }
    recover('SAN', null, initial.base.SAN);
    for (const [key, label] of [['HP', 'HP'], ['MP', 'MP'], ['luck', '幸運']]) {
      const { value, max } = sheet.status[label];
      if (value != null && value !== (max ?? initial.scores[key])) data.remaining[key] = value;
    }
    data.remaining.SAN = sheet.status.SAN.value;
    if (sheet.status.SAN.max !== initial.status.SAN.max) data.sanMaximum = sheet.status.SAN.max;
    if (sheet.edition === 7) {
      if (initial.moveBase == null) data.fallback.move = sheet.move;
      data.moveBonus = initial.moveBase != null && sheet.move != null ? sheet.move - initial.moveBase : number(original?.userMOV);
      data.fallback.build = sheet.build;
    }
    if (sheet.damageBonus && sheet.damageBonus.replace(/^\+0$/, '0') !== initial.damageBonus) data.damageOverride = sheet.damageBonus;
  }
  const figures = cocFigures(sheet);
  Object.assign(sheet, { abilities: figures.effective, status: figures.status, build: figures.build, move: figures.move,
    damageBonus: figures.damageBonus, idea: figures.scores.idea, knowledge: figures.scores.knowledge });
}

export function blank(rule = 6) {
  const system = Object.hasOwn(gameNames, rule) ? rule : 'coc';
  const extra = Object.hasOwn(extraGames, system) ? extraGames[system] : null;
  const scores = extra ? Object.keys(extra.abilities) : system === 'emoklore' ? Object.keys(emoAbilities) : system === 'coc' ? abilities : [];
  const sheet = {
    system, edition: system === 'coc' ? (Number(rule) === 7 ? 7 : 6) : null, name: '', reading: '', occupation: '', age: '', sex: '', birthplace: '', residence: '',
    height: '', weight: '', hair: '', eyes: '', skin: '',
    tags: [], favorite: false, state: 'active', portrait: '', source: { kind: 'local', url: '' },
    abilities: Object.fromEntries(scores.map(key => [key, null])),
    status: Object.fromEntries(statusFor(system).map(key => [key, { value: null, max: null }])),
    damageBonus: '', build: null, move: null, idea: null, knowledge: null,
    skills: [], weapons: [], possessions: [],
    background: '', money: '', memo: '', privateMemo: '', palette: '',
  };
  if (system === 'emoklore') {
    sheet.skills = emoSkillDefaults();
    sheet.status.共鳴 = { value: 1, max: 10 };
    sheet.emoklore = { emotions: { surface: '', hidden: '', roots: '' }, permanent: 0, echoes: [], abilityBonus: 0, skillBonus: 0 };
  }
  if (system === 'shinobigami') {
    sheet.shinobigami = {
      ...Object.fromEntries([...Object.keys(shinobiFields), ...Object.keys(shinobiScenario)].map(key => [key, ''])), race: '1',
      learned: [], damaged: [], gaps: [], wrapGap: false, wrapColumns: false, wrapRows: false,
      ninpo: [], ougi: [], backgrounds: [], relations: [], tools: [{ name: '兵糧丸', count: '', detail: '' }, { name: '神通丸', count: '', detail: '' }, { name: '遁甲符', count: '', detail: '' }],
    };
  }
  if (extra) {
    sheet[system] = {};
    readExtraFields(sheet[system], extra, {});
    if (system === 'insane') {
      sheet.status.生命力 = { value: 6, max: 6 };
      sheet.status.正気度 = { value: 6, max: 6 };
    }
  }
  return sheet;
}

const skillFields = ['base', 'occupation', 'interest', 'growth', 'other'];
export const pointTotal = skill => skillFields.reduce((total, key) => total + (number(skill[key]) ?? 0), 0);

export function normalize(input = {}) {
  const sheet = blank(input.system !== 'coc' && Object.hasOwn(gameNames, input.system) ? input.system : input.edition);
  for (const key of ['name', 'reading', 'occupation', 'age', 'sex', 'birthplace', 'residence', 'height', 'weight', 'hair', 'eyes', 'skin', 'damageBonus', 'background', 'money', 'memo', 'privateMemo', 'palette']) sheet[key] = string(input[key]);
  sheet.name = sheet.name.trim();
  sheet.portrait = imageUrl(input.portrait);
  sheet.favorite = input.favorite === true;
  sheet.state = ['active', 'retired', 'lost'].includes(input.state) ? input.state : 'active';
  sheet.tags = [...new Set(list(input.tags).map(x => string(x).trim()).filter(Boolean))];
  sheet.source = {
    kind: Object.hasOwn(sources, input.source?.kind) ? input.source.kind : 'local',
    url: webUrl(input.source?.url),
  };
  if (input.source?.original && typeof input.source.original === 'object') sheet.source.original = input.source.original;
  for (const key of Object.keys(sheet.abilities)) sheet.abilities[key] = number(input.abilities?.[key]);
  for (const key of statusFor(sheet.system)) {
    if (input.status?.[key]) sheet.status[key] = { value: number(input.status[key].value), max: number(input.status[key].max) };
  }
  for (const key of ['build', 'move', 'idea', 'knowledge']) sheet[key] = number(input[key]);
  sheet.skills = list(input.skills).map(s => ({
    name: string(s?.name).trim(), category: categories.includes(s?.category) ? s.category : 'その他',
    value: number(s?.value), ...Object.fromEntries(skillFields.map(key => [key, number(s?.[key])])),
  })).filter(s => s.name);
  if (sheet.system === 'coc') readCocScores(sheet, input);
  sheet.weapons = rows(input.weapons, ['name', 'value', 'damage', 'range', 'attacks', 'ammo', 'hp', 'malfunction', 'detail']);
  const itemFields = ['name', 'count', 'price', 'detail'];
  if (sheet.system === 'emoklore' || sheet.system === 'coc') itemFields.push('scope');
  sheet.possessions = rows(input.possessions, itemFields);
  if (sheet.system === 'emoklore') {
    const game = input.emoklore || {};
    sheet.skills = list(input.skills).map(row => ({
      id: string(row?.id) || null, name: string(row?.name).trim(), specialty: string(row?.specialty).trim(),
      marker: Object.hasOwn(emoMarkers, row?.marker) ? row.marker : 'custom',
      level: whole(row?.level), ability: Object.hasOwn(emoAbilities, row?.ability) ? row.ability : '',
      abilityAuto: row?.abilityAuto !== false, target: number(row?.target),
    })).filter(row => row.name);
    sheet.emoklore = {
      emotions: Object.fromEntries(Object.keys(emotions).map(key => [key, string(game.emotions?.[key])])),
      permanent: whole(game.permanent), abilityBonus: Math.trunc(number(game.abilityBonus) ?? 0), skillBonus: Math.trunc(number(game.skillBonus) ?? 0),
      echoes: list(game.echoes).map(row => ({ scenario: string(row?.scenario), emotion: string(row?.emotion), consumed: row?.consumed === true }))
        .filter(row => row.scenario || row.emotion),
    };
  }
  if (sheet.system === 'shinobigami') {
    const game = input.shinobigami || {};
    const choices = (values, limit) => [...new Set(list(values).filter(key => Number.isInteger(key) && key >= 0 && key < limit))];
    for (const key of [...Object.keys(shinobiFields), ...Object.keys(shinobiScenario)]) sheet.shinobigami[key] = string(game[key]);
    const learned = new Map(list(game.learned).filter(row => cellId(row?.id)).map(row => [row.id, { id: row.id, hidden: row.hidden === true, disabled: row.disabled === true }]));
    Object.assign(sheet.shinobigami, {
      learned: [...learned.values()],
      damaged: choices(game.damaged, 6), gaps: choices(game.gaps, 5),
      wrapGap: game.wrapGap === true, wrapColumns: game.wrapColumns === true, wrapRows: game.wrapRows === true,
      ninpo: rows(game.ninpo, Object.keys(shinobiNinpo)),
      ougi: rows(game.ougi, Object.keys(shinobiOugi)),
      backgrounds: rows(game.backgrounds, Object.keys(shinobiBackgrounds)),
      relations: rows(game.relations, Object.keys(shinobiRelations)),
      tools: game.tools ? rows(game.tools, Object.keys(shinobiTools)) : sheet.shinobigami.tools,
    });
  }
  if (Object.hasOwn(extraGames, sheet.system)) readExtraFields(sheet[sheet.system], extraGames[sheet.system], input[sheet.system] ?? {});
  return sheet;
}

function readExtraFields(data, config, input) {
  const fields = { ...config.profile, ...config.derived };
  for (const section of Object.values(config.sections)) {
    Object.assign(fields, section.fields);
    for (const [key, { columns }] of Object.entries(section.tables)) {
      const keys = Object.keys(columns);
      if (config === extraGames.insane && key === 'talents') keys.push('cell');
      data[key] = rows(input[key], keys);
    }
  }
  for (const key of Object.keys(fields)) data[key] = string(input[key]);
  if (config === extraGames.insane) data.gaps = Object.fromEntries([...'abcdef'].map(key => [key, input.gaps?.[key] === '1' ? '1' : null]));
}

const whole = value => Math.max(0, Math.trunc(number(value) ?? 0));

function rows(value, fields) {
  return list(value).map(row => Object.fromEntries(fields.map(key => [key, string(row?.[key])]))).filter(row => row.name.trim());
}

export function sharedMemo(sheet, include) {
  return include ? [sheet.background, sheet.memo].filter(Boolean).join('\n\n') : '';
}

const paletteSections = {
  6: ['基本判定', '能力値判定', '技能判定', 'ダメージ'],
  7: ['基本判定', '能力値判定', '技能判定', 'ダメージ'],
  emoklore: ['基本判定', '技能判定', 'ダメージ'],
  shinobigami: ['基本判定', '技能判定'], insane: ['基本判定', '技能判定'],
  dx3: ['基本判定', '能力値判定', '技能判定', 'コンボ'], gaiacare: [], '10_st': [],
};

export function defaultPaletteTemplate(rule) {
  const sections = [...(paletteSections[rule] ?? []), '追加パレット'];
  return { layout: sections.map(section => `{{${section}}}`).join('\n'), line: '{{判定式}} {{項目名}}' };
}

function fillPalette(template, values) {
  return template.replace(/\{\{([^{}\r\n]+)\}\}/gu, (match, key) => Object.hasOwn(values, key) ? values[key] : match);
}

function paletteLine(format, expression, label) {
  return format ? fillPalette(format, { 判定式: expression, 項目名: label }) : `${expression} ${label}`;
}

function paletteCommands(sheet, groups, template, deduplicate = true) {
  if (!template) {
    const commands = [...Object.values(groups).flat(), ...(deduplicate ? sheet.palette.split(/\r?\n/u) : [sheet.palette])].filter(Boolean);
    return (deduplicate ? [...new Set(commands)] : commands).join('\n');
  }
  const values = { ...Object.fromEntries([...new Set(Object.values(paletteSections).flat())].map(key => [key, (groups[key] ?? []).filter(Boolean).join('\n')])),
    追加パレット: sheet.palette, キャラクター名: plainLabel(sheet.name), ゲームシステム: ruleName(sheet) };
  return template.layout.split(/\r?\n/u).flatMap(line => {
    const rendered = fillPalette(line, values);
    return !rendered && line ? [] : [rendered];
  }).join('\n');
}

export function ccfolia(sheet, includeMemo = false, template = null) {
  if (sheet.system === 'emoklore') return emoPiece(sheet, includeMemo, template);
  if (sheet.system === 'shinobigami') return shinobiPiece(sheet, includeMemo, template);
  if (sheet.system === 'insane') return insanePiece(sheet, includeMemo, template);
  if (sheet.system === 'dx3') return dx3Piece(sheet, includeMemo, template);
  if (sheet.system === 'gaiacare' || sheet.system === '10_st') {
    const definitions = extraGames[sheet.system].abilities;
    const params = Object.entries(definitions).flatMap(([key, label]) => sheet.abilities[key] == null ? [] : [{ label, value: String(sheet.abilities[key]) }]);
    return piece(sheet, { memo: sharedMemo(sheet, includeMemo), initiative: 0, status: gameStatus(sheet, {}), params, groups: {}, template });
  }
  const command = sheet.edition === 7 ? 'CC' : 'CCB';
  const roll = (value, name) => value == null ? '' : paletteLine(template?.line, `${command}<=${value}`, name.replace(/[\r\n]/g, ' '));
  const status = statusNames.flatMap(label => {
    const { value, max } = sheet.status[label];
    return value == null && max == null ? [] : [{ label, value: value ?? max, max: max ?? value }];
  });
  const params = abilities.flatMap(label => sheet.abilities[label] == null ? [] : [{ label, value: String(sheet.abilities[label]) }]);
  if (sheet.damageBonus || sheet.weapons.some(row => /\bDB\b/i.test(row.damage))) params.push({ label: 'DB', value: sheet.damageBonus || '0' });
  const groups = {
    基本判定: [status.some(row => row.label === 'SAN') ? roll('{SAN}', '正気度ロール') : '',
      status.some(row => row.label === '幸運') ? roll('{幸運}', '幸運') : '', roll(sheet.idea, 'アイデア'), roll(sheet.knowledge, '知識')],
    能力値判定: abilities.map(key => roll(sheet.abilities[key] == null ? null : sheet.abilities[key] * (sheet.edition === 6 ? 5 : 1), sheet.edition === 6 ? `${key}×5` : key)),
    技能判定: sheet.skills.map(skill => roll(skill.value, skill.name)),
    ダメージ: sheet.weapons.flatMap(weapon => weapon.damage ? [paletteLine(template?.line, weapon.damage.replace(/\bDB\b/gi, '{DB}'), weapon.name)] : []),
  };
  const commands = paletteCommands(sheet, groups, template, false);
  return { kind: 'character', data: { name: sheet.name || '無名の探索者', memo: sharedMemo(sheet, includeMemo),
    initiative: sheet.abilities.DEX ?? 0, externalUrl: sheet.source.url, status, params, commands } };
}

function piece(sheet, { memo, initiative, status, params, groups, template }) {
  return { kind: 'character', data: { name: sheet.name || '名称未設定', memo, initiative, externalUrl: sheet.source.url,
    status, params, commands: paletteCommands(sheet, groups, template) } };
}

function gameStatus(sheet, defaults) {
  return statusFor(sheet.system).flatMap(label => {
    const fields = sheet.status[label];
    const value = fields.value ?? fields.max ?? defaults[label];
    return value == null ? [] : [{ label, value, max: fields.max ?? defaults[label] ?? value }];
  });
}

function emoPiece(sheet, includeMemo, template) {
  const params = Object.entries(emoAbilities).flatMap(([key, label]) => sheet.abilities[key] == null ? [] : [{ label, value: String(sheet.abilities[key]) }]);
  params.push({ label: '強度', value: '1' });
  const skills = [];
  for (const row of sheet.skills) {
    const target = emoTarget(row, sheet.abilities);
    if (!row.level || target == null) continue;
    skills.push(paletteLine(template?.line, `${row.level}DM<=${target}`, `${row.name}${row.specialty ? '：' + row.specialty : ''}`.replace(/[\r\n]/g, ' ')));
  }
  const groups = { 基本判定: ['{共鳴}DM<={強度} 共鳴判定', '{共鳴}DM<={強度}E1 共鳴判定（ダイス＋1）'], 技能判定: skills,
    ダメージ: sheet.weapons.filter(row => row.damage).map(row => paletteLine(template?.line, row.damage.replace(/[\r\n]/g, ' '), `${row.name} ダメージ`.replace(/[\r\n]/g, ' '))) };
  const emotion = sheet.emoklore.emotions;
  const memo = includeMemo ? [sharedMemo(sheet, true), emotion.surface && '表の感情：' + emotion.surface, emotion.roots && 'ルーツ：' + emotion.roots].filter(Boolean).join('\n') : '';
  const speed = sheet.skills.find(row => row.id === 'speed')?.level ?? 0;
  return piece(sheet, { memo, initiative: (sheet.abilities.body ?? 0) + speed,
    status: gameStatus(sheet, { ...emoVitals(sheet.abilities), 共鳴: 1 }), params, groups, template });
}

function shinobiPiece(sheet, includeMemo, template) {
  const data = sheet.shinobigami;
  // A secret trained skill can reveal itself through substitute target numbers.
  const visible = { ...data, learned: data.learned.filter(skill => !skill.hidden) };
  const skills = [];
  for (const [row, names] of shinobiMatrix.entries()) {
    for (const [column, name] of names.entries()) {
      const target = shinobiTarget(visible, row, column);
      if (target != null) skills.push(paletteLine(template?.line, `SG>=${target}`, `《${name}》`));
    }
  }
  const status = [...gameStatus(sheet, {
    生命力: shinobiCategories.length - data.damaged.length,
    追加生命力: null, プロット: 0,
  }), ...shinobiCategories.map((label, column) => ({ label, value: data.damaged.includes(column) ? 0 : 1, max: 1 }))];
  const vitality = status.find(row => row.label === '生命力');
  vitality.max = sheet.status.生命力.max ?? shinobiCategories.length;
  status.find(row => row.label === 'プロット').max = sheet.status.プロット.max ?? 7;
  const memo = includeMemo ? [data.subclan || data.clan, data.rank, data.mission, sharedMemo(sheet, true)].filter(Boolean).join('\n') : '';
  return piece(sheet, { memo, initiative: sheet.status.プロット.value ?? 0, status, params: [], template,
    groups: { 基本判定: ['SG>=5 行為判定', 'ET 感情表', 'FT ファンブル表', 'WT 変調表'], 技能判定: skills } });
}

function plainLabel(value) {
  return value.replace(/[\r\n{}]/g, ' ').trim();
}

function insanePiece(sheet, includeMemo, template) {
  const data = sheet.insane;
  const skills = [];
  for (const talent of data.talents) {
    const target = number(talent.target) ?? 5;
    if (talent.hidden !== '1' && Number.isInteger(target) && target >= 2) {
      skills.push(paletteLine(template?.line, `2D6>=${target}`, `《${plainLabel(talent.name)}》`));
    }
  }
  return piece(sheet, { memo: sharedMemo(sheet, includeMemo), initiative: sheet.status.プロット.value ?? 0,
    status: gameStatus(sheet, {}), params: [], groups: { 基本判定: ['2D6>=5 行為判定'], 技能判定: skills }, template });
}

function dx3Piece(sheet, includeMemo, template) {
  const definitions = extraGames.dx3.abilities;
  const params = Object.entries(definitions).flatMap(([key, label]) => sheet.abilities[key] == null
    ? [] : [{ label, value: String(sheet.abilities[key]) }]);
  params.push({ label: '侵蝕D', value: '0' }, { label: 'C値', value: '10' });
  const roll = (base, value, label, crit = '{C値}') => {
    const modifier = number(value) ?? 0;
    return paletteLine(template?.line, `(${base}+{侵蝕D})DX${modifier > 0 ? '+' : ''}${modifier || ''}@${crit}`, plainLabel(label));
  };
  const groups = { 基本判定: ['1D10 登場侵蝕'], 能力値判定: params.slice(0, -2).map(({ label }) => roll(`{${label}}`, 0, label + '判定')), 技能判定: [], コンボ: [] };
  for (const talent of sheet.dx3.talents) {
    const key = Object.keys(definitions).find(key => key === talent.ability || definitions[key] === talent.ability);
    if (key && sheet.abilities[key] != null) groups.技能判定.push(roll(`{${definitions[key]}}`, talent.value, `《${talent.name}》`));
  }
  for (const combo of sheet.dx3.combos) {
    const dice = number(combo.dice);
    const crit = number(combo.critical);
    if (Number.isInteger(dice) && dice > 0) groups.コンボ.push(roll(dice, combo.value, combo.name, Number.isInteger(crit) && crit >= 2 && crit <= 10 ? crit : '{C値}'));
  }
  return piece(sheet, { memo: sharedMemo(sheet, includeMemo), initiative: number(sheet.dx3.initiative) ?? 0,
    status: gameStatus(sheet, {}), params, groups, template });
}

export const backupFormat = 'investigator-archive';
