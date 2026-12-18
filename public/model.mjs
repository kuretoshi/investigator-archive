import { cellId, emoAbilities, emoMarkers, emoSkillDefaults, emoTarget, emoVitals, emotions, shinobiBackgrounds, shinobiCategories, shinobiFields, shinobiMatrix, shinobiNinpo, shinobiOugi, shinobiRelations, shinobiScenario, shinobiTarget, shinobiTools } from './game-rules.mjs';

export const abilities = ['STR', 'CON', 'POW', 'DEX', 'APP', 'SIZ', 'INT', 'EDU'];
export const statusNames = ['HP', 'MP', 'SAN', '幸運'];
export const categories = ['戦闘', '探索', '行動', '交渉', '知識', 'その他'];
export const sources = { local: 'ローカル作成', iachara: 'いあきゃら', hokanjo: 'キャラクター保管所', charaeno: 'Charaeno', charash: 'キャラッシュ', shinobi: 'キャラクターシート倉庫', ccfolia: 'ココフォリア' };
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

export function statusFor(system) {
  if (system === 'emoklore') return ['HP', 'MP', '共鳴'];
  if (system === 'shinobigami') return ['生命力', '追加生命力', 'プロット'];
  return statusNames;
}

export function blank(rule = 6) {
  const system = rule === 'emoklore' || rule === 'shinobigami' ? rule : 'coc';
  const sheet = {
    system, edition: system === 'coc' ? (Number(rule) === 7 ? 7 : 6) : null, name: '', reading: '', occupation: '', age: '', sex: '', birthplace: '', residence: '',
    height: '', weight: '', hair: '', eyes: '', skin: '',
    tags: [], favorite: false, state: 'active', portrait: '', source: { kind: 'local', url: '' },
    abilities: Object.fromEntries((system === 'emoklore' ? Object.keys(emoAbilities) : system === 'coc' ? abilities : []).map(key => [key, null])),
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
  return sheet;
}

const skillFields = ['base', 'occupation', 'interest', 'growth', 'other'];
export const pointTotal = skill => skillFields.reduce((total, key) => total + (number(skill[key]) ?? 0), 0);

export function normalize(input = {}) {
  const sheet = blank(input.system === 'emoklore' || input.system === 'shinobigami' ? input.system : input.edition);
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
  sheet.weapons = rows(input.weapons, ['name', 'value', 'damage', 'range', 'attacks', 'ammo', 'hp', 'malfunction', 'detail']);
  sheet.possessions = rows(input.possessions, sheet.system === 'emoklore' ? ['name', 'count', 'price', 'detail', 'scope'] : ['name', 'count', 'price', 'detail']);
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
  return sheet;
}

const whole = value => Math.max(0, Math.trunc(number(value) ?? 0));

function rows(value, fields) {
  return list(value).map(row => Object.fromEntries(fields.map(key => [key, string(row?.[key])]))).filter(row => row.name.trim());
}

export function sharedMemo(sheet, include) {
  return include ? [sheet.background, sheet.memo].filter(Boolean).join('\n\n') : '';
}

export function ccfolia(sheet, includeMemo = false) {
  if (sheet.system === 'emoklore') return emoPiece(sheet, includeMemo);
  if (sheet.system === 'shinobigami') return shinobiPiece(sheet, includeMemo);
  const command = sheet.edition === 7 ? 'CC' : 'CCB';
  const roll = (value, name) => value == null ? '' : `${command}<=${value} ${name.replace(/[\r\n]/g, ' ')}`;
  const status = statusNames.flatMap(label => {
    const { value, max } = sheet.status[label];
    return value == null && max == null ? [] : [{ label, value: value ?? max, max: max ?? value }];
  });
  const params = abilities.flatMap(label => sheet.abilities[label] == null ? [] : [{ label, value: String(sheet.abilities[label]) }]);
  if (sheet.damageBonus || sheet.weapons.some(row => /\bDB\b/i.test(row.damage))) params.push({ label: 'DB', value: sheet.damageBonus || '0' });
  const commands = [
    status.some(row => row.label === 'SAN') ? `${command}<={SAN} 正気度ロール` : '',
    status.some(row => row.label === '幸運') ? `${command}<={幸運} 幸運` : '',
    roll(sheet.idea, 'アイデア'), roll(sheet.knowledge, '知識'),
    ...abilities.map(key => roll(sheet.abilities[key] == null ? null : sheet.abilities[key] * (sheet.edition === 6 ? 5 : 1), sheet.edition === 6 ? `${key}×5` : key)),
    ...sheet.skills.map(skill => roll(skill.value, skill.name)),
    ...sheet.weapons.flatMap(weapon => weapon.damage ? [`${weapon.damage.replace(/\bDB\b/gi, '{DB}')} ${weapon.name}`] : []),
    sheet.palette,
  ].filter(Boolean).join('\n');
  return { kind: 'character', data: { name: sheet.name || '無名の探索者', memo: sharedMemo(sheet, includeMemo),
    initiative: sheet.abilities.DEX ?? 0, externalUrl: sheet.source.url, status, params, commands } };
}

function piece(sheet, { memo, initiative, status, params, commands }) {
  return { kind: 'character', data: { name: sheet.name || '名称未設定', memo, initiative, externalUrl: sheet.source.url,
    status, params, commands: [...new Set([...commands, ...sheet.palette.split(/\r?\n/u)].filter(Boolean))].join('\n') } };
}

function gameStatus(sheet, defaults) {
  return statusFor(sheet.system).flatMap(label => {
    const fields = sheet.status[label];
    const value = fields.value ?? fields.max ?? defaults[label];
    return value == null ? [] : [{ label, value, max: fields.max ?? defaults[label] ?? value }];
  });
}

function emoPiece(sheet, includeMemo) {
  const params = Object.entries(emoAbilities).flatMap(([key, label]) => sheet.abilities[key] == null ? [] : [{ label, value: String(sheet.abilities[key]) }]);
  params.push({ label: '強度', value: '1' });
  const commands = ['{共鳴}DM<={強度} 共鳴判定', '{共鳴}DM<={強度}E1 共鳴判定（ダイス＋1）'];
  for (const row of sheet.skills) {
    const target = emoTarget(row, sheet.abilities);
    if (!row.level || target == null) continue;
    commands.push(`${row.level}DM<=${target} ${row.name}${row.specialty ? '：' + row.specialty : ''}`.replace(/[\r\n]/g, ' '));
  }
  for (const row of sheet.weapons) if (row.damage) commands.push(`${row.damage} ${row.name} ダメージ`.replace(/[\r\n]/g, ' '));
  const emotion = sheet.emoklore.emotions;
  const memo = includeMemo ? [sharedMemo(sheet, true), emotion.surface && '表の感情：' + emotion.surface, emotion.roots && 'ルーツ：' + emotion.roots].filter(Boolean).join('\n') : '';
  const speed = sheet.skills.find(row => row.id === 'speed')?.level ?? 0;
  return piece(sheet, { memo, initiative: (sheet.abilities.body ?? 0) + speed,
    status: gameStatus(sheet, { ...emoVitals(sheet.abilities), 共鳴: 1 }), params, commands });
}

function shinobiPiece(sheet, includeMemo) {
  const data = sheet.shinobigami;
  // A secret trained skill can reveal itself through substitute target numbers.
  const visible = { ...data, learned: data.learned.filter(skill => !skill.hidden) };
  const commands = ['SG>=5 行為判定', 'ET 感情表', 'FT ファンブル表', 'WT 変調表'];
  for (const [row, names] of shinobiMatrix.entries()) {
    for (const [column, name] of names.entries()) {
      const target = shinobiTarget(visible, row, column);
      if (target != null) commands.push(`SG>=${target} 《${name}》`);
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
  return piece(sheet, { memo, initiative: sheet.status.プロット.value ?? 0, status, params: [], commands });
}

export const backupFormat = 'investigator-archive';
