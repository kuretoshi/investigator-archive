import { cellCoords, cellId, emoAbilities, emoSkillDefaults, emoTarget, emoVitals, shinobiCategories, shinobiMatrix, shinobiId } from './game-rules.mjs';
import { blank, list, normalize, number, sharedMemo, string, webUrl } from './model.mjs';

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

export function fromCharash(raw, url = '') {
  const emo = raw?.systems?.emoklore;
  if (raw?.format !== 'charash-character' || raw.formatVersion !== 1 || !emo) throw new Error('キャラッシュのエモクロアTRPGシート（JSON形式 v1）を指定してください。');
  const p = raw.profile || {};
  const values = Object.fromEntries(Object.keys(emoAbilities).map(key => [key, number(emo.abilities?.[key]?.value) ?? number(emo.abilities?.[key]?.base)]));
  const defaults = emoVitals(values);
  const resonance = emo.resonance?.level;
  const skills = list(emo.skills).filter(skill => skill?.name && skill.marker !== 'resonance' && skill.id !== 'resonance').map(skill => {
    const row = { ...skill, target: null };
    if (number(skill.value) != null && emoTarget(row, values) !== number(skill.value)) row.target = skill.value;
    return row;
  });
  const token = /^[\w-]{4,80}$/.test(string(raw.charash?.sourceToken)) ? raw.charash.sourceToken : '';
  return normalize({
    system: 'emoklore', name: p.name, reading: p.nameKana, occupation: p.occupation, sex: p.gender, birthplace: p.origin,
    age: p.age?.value, height: p.height, weight: p.weight, hair: p.hairColor, eyes: p.eyeColor, tags: p.tags,
    state: p.lost ? 'lost' : 'active', portrait: list(raw.images).map(row => row?.url).find(value => webUrl(value)),
    background: p.background, memo: [note(p.memos), note(emo.systemMemos)].filter(Boolean).join('\n\n'), palette: emo.palette,
    abilities: values, skills, status: {
      HP: stat(emo.derived?.hp?.value ?? emo.derived?.hp?.override ?? defaults.HP),
      MP: stat(emo.derived?.mp?.value ?? emo.derived?.mp?.override ?? defaults.MP),
      共鳴: stat(number(resonance?.value) ?? ((number(resonance?.acquired) ?? 1) + (number(resonance?.permanent) ?? 0)), 10),
    },
    emoklore: { emotions: emo.resonance?.emotions, permanent: resonance?.permanent, echoes: emo.echoes,
      abilityBonus: emo.points?.ability?.bonus, skillBonus: emo.points?.skill?.bonus },
    possessions: [...list(p.items).map(row => ({ ...charashItem(row), scope: 'profile' })), ...list(emo.items).map(charashItem)],
    weapons: list(emo.weapons).map(row => ({ ...charashItem(row), value: row?.skill?.name, damage: row?.damage, range: row?.range,
      attacks: row?.attacks, ammo: row?.ammo, malfunction: row?.malfunction, hp: row?.durability })),
    source: { kind: 'charash', url: url || (token ? `https://charash.jp/view/${token}/emoklore` : ''), original: raw },
  });
}

export function charashToken(url) {
  const href = webUrl(url);
  if (!href) return '';
  const parsed = new URL(href);
  return parsed.hostname === 'charash.jp' ? parsed.pathname.match(/^\/view\/([\w-]{4,80})(?:\/emoklore)?\/?$/)?.[1] || '' : '';
}

export function toCharash(sheet, includeMemo = false, update = false) {
  const game = sheet.emoklore;
  const vitals = emoVitals(sheet.abilities);
  const level = int(sheet.status.共鳴.value ?? 1);
  const token = update ? charashToken(sheet.source.url) : '';
  const profile = {
    name: sheet.name, nameKana: sheet.reading, occupation: sheet.occupation, age: { value: sheet.age, auto: false },
    gender: sheet.sex, origin: sheet.birthplace, height: sheet.height, weight: sheet.weight,
    hairColor: sheet.hair, eyeColor: sheet.eyes, tags: sheet.tags, lost: sheet.state === 'lost',
  };
  const commonItems = sheet.possessions.filter(row => row.scope === 'profile');
  if (commonItems.length || (token && list(sheet.source.original?.profile?.items).length)) profile.items = commonItems.map(toCharashItem);
  if (includeMemo && sheet.background) profile.background = sheet.background;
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
  if (includeMemo && sheet.memo && !token) emo.systemMemos = [{ title: '探索者アーカイブ', body: sheet.memo }];
  return {
    format: 'charash-character', formatVersion: 1, profile, systems: { emoklore: emo },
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
