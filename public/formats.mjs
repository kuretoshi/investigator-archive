import { abilities, allocateSkill as allocate, backupFormat, blank, categories, list, nameParts, normalize, number, sharedMemo, skillKey, string, webUrl } from './model.mjs';
import { fromCharashSheets, fromShinobi, parseGamePiece } from './game-formats.mjs';
import { fromDxHokanjo, fromDxWarehouse, fromDxYtsheet, fromInsaneWarehouse, isDxWarehouse, isDxYtsheet, isInsaneWarehouse, parseExtraPiece } from './extra-formats.mjs';

const iaGroups = ['battleSkills', 'searchSkills', 'actionSkills', 'negotiationSkills', 'knowledgeSkills'];
const hokanjoGroups = {
  B: ['回避', 'キック', '組み付き', 'こぶし（パンチ）', '頭突き', '投擲', 'マーシャルアーツ', '拳銃', 'サブマシンガン', 'ショットガン', 'マシンガン', 'ライフル'],
  F: ['応急手当', '鍵開け', '隠す', '隠れる', '聞き耳', '忍び歩き', '写真術', '精神分析', '追跡', '登攀', '図書館', '目星'],
  A: ['運転', '機械修理', '重機械操作', '乗馬', '水泳', '製作', '操縦', '跳躍', '電気修理', 'ナビゲート', '変装'],
  C: ['言いくるめ', '信用', '説得', '値切り', '母国語'],
  K: ['医学', 'オカルト', '化学', 'クトゥルフ神話', '芸術', '経理', '考古学', 'コンピューター', '心理学', '人類学', '生物学', '地質学', '電子工学', '天文学', '博物学', '物理学', '法律', '薬学', '歴史'],
};
const specialties = { 運転: 'unten_bunya', 製作: 'seisaku_bunya', 操縦: 'main_souju_norimono', 母国語: 'mylang_name', 芸術: 'geijutu_bunya' };
const defaultSixth = {
  B: [0, 25, 25, 50, 10, 25, 1, 20, 15, 30, 15, 25],
  F: [30, 1, 15, 10, 25, 10, 10, 1, 10, 40, 25, 25],
  A: [20, 20, 1, 5, 25, 5, 1, 25, 10, 10, 1],
  C: [5, 15, 15, 5, 0],
  K: [5, 5, 1, 0, 5, 10, 1, 1, 5, 1, 1, 1, 1, 1, 10, 1, 5, 1, 20],
};
const seventhOrder = ['STR', 'CON', 'DEX', 'APP', 'POW', 'SIZ', 'INT', 'EDU'];
const seventhBases = new Map(Object.entries({
  0: ['クトゥルフ神話', '信用'],
  1: ['医学', '鍵開け', '考古学', '重機械操作', '人類学', '精神分析', '操縦', '電子工学', 'ほかの言語'],
  5: ['言いくるめ', 'オカルト', '鑑定', '芸術／製作', '経理', 'コンピューター', '乗馬', '変装', '法律', '歴史'],
  10: ['機械修理', 'サバイバル', '自然', '心理学', '説得', '追跡', '手さばき', '電気修理', 'ナビゲート'],
  15: ['威圧', '魅惑'],
  20: ['運転', '隠密', '聞き耳', '射撃（拳銃）', '水泳', '跳躍', '投擲', '登攀', '図書館'],
  25: ['近接戦闘（格闘）', '射撃（ライフル／ショットガン）', '目星'],
  30: ['応急手当'],
}).flatMap(([value, names]) => names.map(name => [skillKey(name), Number(value)])));
const abilityOrder = edition => edition === 7 ? seventhOrder : abilities;
const total = (...values) => values.some(x => number(x) != null) ? values.reduce((sum, x) => sum + (number(x) ?? 0), 0) : null;
const stat = (value, max = value) => ({ value: number(value), max: number(max) });
const textLines = value => value.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const tags = value => Array.isArray(value) ? value : string(value).split(/[\s,、]+/u);
const pick = (object, fields) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, object?.[v]]));
const linesOf = (object, labels) => Object.entries(labels).flatMap(([key, label]) => string(object?.[key]).trim() ? [`${label}：${object[key]}`] : []).join('\n');
const joinSections = (...parts) => parts.filter(part => string(part).trim()).join('\n\n');
const addPart = (name, part) => part && name ? `${name}（${part}）` : string(name);

function moveBase({ STR, DEX, SIZ }) {
  return STR > SIZ && DEX > SIZ ? 9 : STR < SIZ && DEX < SIZ ? 7 : 8;
}

function damageBase({ STR, SIZ }, edition) {
  if (STR == null || SIZ == null) return { damageBonus: '', build: null };
  const sum = STR + SIZ;
  if (edition === 6) {
    if (sum < 13) return { damageBonus: '-1D6', build: null };
    if (sum < 17) return { damageBonus: '-1D4', build: null };
    if (sum < 25) return { damageBonus: '0', build: null };
    if (sum < 33) return { damageBonus: '+1D4', build: null };
    return { damageBonus: `+${1 + Math.max(0, Math.floor((sum - 41) / 16) + 1)}D6`, build: null };
  }
  const steps = [[65, '-2', -2], [85, '-1', -1], [125, '+0', 0], [165, '+1D4', 1], [205, '+1D6', 2]];
  const step = steps.find(([limit]) => sum < limit);
  if (step) return { damageBonus: step[1], build: step[2] };
  const extra = Math.floor((sum - 205) / 80);
  return { damageBonus: `+${2 + extra}D6`, build: 3 + extra };
}

function imported(sheet, kind, url, original) {
  return normalize({ ...sheet, source: { kind, url, original } });
}

export function fromCharaeno(raw, edition, url = '') {
  const a = raw.attribute;
  return imported({
    ...pick(raw, { name: 'name', occupation: 'occupation', age: 'age', sex: 'sex', residence: 'residence', birthplace: 'birthplace', portrait: 'portraitURL', memo: 'note' }),
    edition,
    abilities: Object.fromEntries(abilities.map(key => [key, raw.characteristics?.[key.toLowerCase()]])),
    status: { HP: stat(a.hp), MP: stat(a.mp), SAN: stat(a.san?.value, a.san?.max), 幸運: stat(a.luck) },
    damageBonus: a.db, move: a.mov, build: a.build, idea: a.idea, knowledge: a.know,
    skills: list(raw.skills).filter(x => x?.name),
    weapons: list(raw.weapons), possessions: list(raw.possessions),
    money: linesOf(raw.credit, { spendingLevel: '支出レベル', income: '年収', cash: '現金', deposit: '預金', assetsDetails: '資産', personalProperty: '動産', realEstate: '不動産' }),
    background: joinSections(
      list(raw.backstory).flatMap(row => list(row.entries).filter(entry => entry.text).map(entry => `${row.name}${entry.keyConnection ? ' ★' : ''}：${entry.text}`)).join('\n'),
      linesOf(raw, { degree: '学位', mentalDisorder: '精神的な障害', mythosTomes: '魔導書', artifactsAndSpells: 'アーティファクトと呪文', encounters: '遭遇した存在' }),
      linesOf(raw.personalData, { address: '住所', description: '容姿の描写', family: '家族と友人', insanity: '狂気', injuries: '負傷', scar: '傷跡' }),
      list(raw.fellows).map(row => `${row.name} ${row.url}`.trim()).join('\n'),
    ),
  }, 'charaeno', url, raw);
}

function groupName(s) {
  return categories.find(category => s.includes(category)) || 'その他';
}

const hokanjoProfile = {
  name: 'pc_name', occupation: 'shuzoku', age: 'age', sex: 'sex', birthplace: 'pc_kigen',
  height: 'pc_height', weight: 'pc_weight', hair: 'color_hair', eyes: 'color_eye', skin: 'color_skin',
};
const hokanjoWeapons = {
  name: 'arms_name', value: 'arms_hit', damage: 'arms_damage', range: 'arms_range', attacks: 'arms_attack_count',
  ammo: 'arms_last_shot', hp: 'arms_vitality', detail: 'arms_sonota',
};
const hokanjoItems = { name: 'item_name', count: 'item_num', price: 'item_tanka', detail: 'item_memo' };
const fromColumns = (raw, fields) => list(raw[fields.name]).map((_, index) =>
  Object.fromEntries(Object.entries(fields).map(([key, column]) => [key, list(raw[column])[index]])));

export function fromHokanjo(raw, url = '') {
  if (raw?.game === 'dx3') return fromDxHokanjo(raw, url);
  if (!['coc', 'coc7'].includes(raw.game) || !Object.hasOwn(raw, 'pc_name')) throw new Error('キャラクター保管所のクトゥルフ6版・7版のシートを指定してください。');
  const edition = raw.game === 'coc7' ? 7 : 6;
  const skills = edition === 7 ? list(raw.SKAN).map((name, index) => {
    const kind = number(raw.SKLN?.[index]);
    return { name: addPart(name, string(raw.SKAM?.[index]).replace(/^\*/, '')), category: kind ? categories[[0, 0, 1, 2, 2, 3, 4][kind]] ?? 'その他' : 'その他',
      value: raw.SKAP?.[index], base: raw.SKAD?.[index], occupation: raw.SKAS?.[index], interest: raw.SKAK?.[index], growth: raw.SKAA?.[index], other: raw.SKAO?.[index] };
  }) : Object.entries(hokanjoGroups).flatMap(([letter, defaults], category) => {
    const p = `T${letter}A`;
    return list(raw[p + 'P']).map((value, index) => {
      const name = defaults[index];
      return { name: name ? addPart(name, raw[specialties[name]]) : list(raw[p + 'Name'])[index - defaults.length],
        category: categories[category], value, base: raw[p + 'D']?.[index], occupation: raw[p + 'S']?.[index],
        interest: raw[p + 'K']?.[index], growth: raw[p + 'A']?.[index], other: raw[p + 'O']?.[index] };
    });
  });
  return imported({
    ...pick(raw, hokanjoProfile), edition, tags: tags(raw.pc_tags), memo: raw.pc_making_memo,
    abilities: Object.fromEntries(abilityOrder(edition).map((key, index) => {
      const i = index + 1;
      const base = number(raw['NA' + i]);
      const adjustments = total(raw['NB' + i], raw['NS' + i], raw['NM' + i]) ?? 0;
      return [key, number(raw['NP' + i]) ?? (base != null || adjustments ? (base ?? 0) + adjustments : null)];
    })),
    status: {
      HP: stat(raw[edition === 7 ? 'NP10' : 'NP9']), MP: stat(raw[edition === 7 ? 'NP11' : 'NP10']),
      SAN: stat(raw.SAN_Left, raw.SAN_Max), 幸運: stat(edition === 7 ? raw.Luck_Left : raw.NP13, edition === 7 ? raw.Luck_start : raw.NP13),
    },
    damageBonus: raw.dmg_bonus, move: edition === 7 ? raw.NP9 : null, build: raw.build_bonus,
    idea: edition === 6 ? raw.NP12 : null, knowledge: edition === 6 ? raw.NP14 : null,
    money: linesOf(raw, { money_lv: '支出レベル', money: '現金', debt: '預金・借金' }),
    skills, weapons: fromColumns(raw, hokanjoWeapons), possessions: fromColumns(raw, hokanjoItems),
  }, 'hokanjo', url, raw);
}

export function fromIachara(raw, url = '') {
  const data = raw.data?.data ?? raw.data ?? raw;
  const p = data.profile;
  const a = data.abilities;
  if (!p || !a || !['6th', '7th'].includes(data.version)) throw new Error('いあきゃらの閲覧用シートを読み込めませんでした。');
  const edition = data.version === '7th' ? 7 : 6;
  const current = (key, fallback = null) => number(a[key]?.sum) ?? total(number(a[key]?.value) ?? fallback, a[key]?.fixedDiff, a[key]?.tmpFixedDiff);
  const values = Object.fromEntries(abilities.map(key => [key, current(key.toLowerCase())]));
  const basicDamage = damageBase(values, edition);
  const move = [values.STR, values.DEX, values.SIZ].every(value => value != null) ? moveBase(values) + (number(a.userMOV) ?? 0) : null;
  const baseHp = values.SIZ == null || values.CON == null ? null : edition === 6 ? Math.ceil((values.SIZ + values.CON) / 2) : Math.floor((values.SIZ + values.CON) / 10);
  const baseMp = values.POW == null ? null : edition === 6 ? values.POW : Math.floor(values.POW / 5);
  const derived = (key, value) => current(key, value);
  const skills = iaGroups.flatMap((group, index) => [...list(data[group]?.static), ...list(data[group]?.additional)].map(row => {
    const base = number(row.defaultPoint) ?? (row.name === '回避' && values.DEX != null ? edition === 6 ? values.DEX * 2 : Math.floor(values.DEX / 2)
      : row.name?.startsWith('母国語') && values.EDU != null ? values.EDU * (edition === 6 ? 5 : 1) : null);
    return { name: addPart(row.name, row.additionalName), category: categories[index], base,
      occupation: row.professionPoint, interest: row.interestPoint, growth: row.growthPoint, other: row.otherPoint,
      value: number(row.sumPoint) ?? total(base, row.professionPoint, row.interestPoint, row.growthPoint, row.otherPoint) };
  }));
  const mythos = skills.find(skill => skill.name === 'クトゥルフ神話')?.value ?? 0;
  return imported({
    ...pick(p, { name: 'name', reading: 'furi', occupation: 'profession', age: 'age', sex: 'sex', birthplace: 'from', height: 'height', weight: 'weight', hair: 'hairColor', eyes: 'eyeColor', skin: 'skinColor' }),
    edition, tags: tags(p.tag), state: p.isLost ? 'lost' : 'active', portrait: list(p.icons).find(icon => webUrl(icon.url))?.url,
    abilities: values, status: {
      HP: stat(derived('hp', baseHp)), MP: stat(derived('mp', baseMp)),
      SAN: stat(number(a.sanCurrent) ?? derived('san', values.POW == null ? null : values.POW * (edition === 6 ? 5 : 1)), 99 - mythos),
      幸運: stat(derived('luck', edition === 6 && values.POW != null ? values.POW * 5 : null)),
    },
    damageBonus: a.userDB || a.db || basicDamage.damageBonus, build: number(a.bld) ?? basicDamage.build,
    move: number(a.mov?.sum ?? a.mov?.value ?? a.mov) ?? (edition === 7 ? move : null),
    idea: derived('ide', values.INT == null ? null : values.INT * (edition === 6 ? 5 : 1)),
    knowledge: derived('know', values.EDU == null ? null : values.EDU * (edition === 6 ? 5 : 1)),
    memo: data.memo, background: joinSections(
      list(data.backstory ?? data.backStory).flatMap(row => row?.value ? [`${row.name ?? row.label ?? row.title ?? '背景'}${row.checked ? ' ★' : ''}：${row.value}`] : []).join('\n'),
      list(data.passedScenarios).map(row => row?.name ?? string(row)).filter(Boolean).join('\n'),
    ),
    money: linesOf(data.incomeAndAssets ?? data.money, { income: '年収', assets: '資産', pocketMoney: '現金', debtMoney: '預金・借金' }),
    skills,
    weapons: list(data.battle).map(row => pick(row, { name: 'name', value: 'probability', damage: 'damage', range: 'range', attacks: 'time', ammo: 'ammoAmount', hp: 'endurance', malfunction: 'failure', detail: 'detail' })),
    possessions: list(data.belongings ?? data.money?.belongings).map(row => pick(row, { name: 'name', count: 'quantity', price: 'unitPrice', detail: 'detail' })),
  }, 'iachara', url, data);
}

function fromPiece(raw, edition) {
  const d = raw.data;
  const a = Object.fromEntries(list(d.params).map(row => [string(row.label).toUpperCase(), number(row.value)]));
  const inferred = /(?:^|\n)CCB<=|×\s*5\b/m.test(string(d.commands)) ? 6 : /(?:^|\n)CC<=/m.test(string(d.commands)) ? 7 : edition;
  const picked = new Set(['SAN', '正気度', '正気度ロール', 'SAN値チェック', 'アイデア', '幸運', '知識', ...abilities, ...abilities.map(x => x + '×5')]);
  const skills = [];
  const palette = [];
  for (const line of string(d.commands).split(/\r?\n/)) {
    const m = line.match(/^\s*(?:CCB?|[1]?D100)(?:\(\d+\))?<=(-?\d+)\s*(.+)$/i);
    const name = m?.[2].trim().replace(/^[【〖［\[]|[】〗］\]]$/g, '').replace(/\s*×\s*5/g, '×5');
    const key = name?.replace(/×5$/, '');
    if (name && abilities.includes(key) && a[key] == null) a[key] = inferred === 6 && name.endsWith('×5') ? Number(m[1]) / 5 : Number(m[1]);
    if (name && !picked.has(name)) skills.push({ name, value: m[1] });
    else if (!m && line.trim() && !/^\s*(?:CCB?|[1]?D100)\s*<=\s*\{(?:SAN|幸運)\}/i.test(line)) palette.push(line);
  }
  if (a.DEX == null) a.DEX = number(d.initiative);
  const status = Object.fromEntries(list(d.status).map(row => [row.label === '正気度' ? 'SAN' : row.label, stat(row.value, row.max)]));
  const url = string(d.externalUrl);
  const kind = url.includes('iachara.com/') ? 'iachara' : /charaeno\.(com|sakasin\.net)\//.test(url) ? 'charaeno' : 'ccfolia';
  return imported({ edition: inferred, name: d.name, abilities: a, status, skills, memo: d.memo, palette: palette.join('\n') }, kind, url, raw);
}

function extractField(text, name) {
  return text.match(new RegExp(`(?:^|[/／]\\s*)${name}\\s*[:：][ \\t　]*([^/／\\n]*)`, 'mu'))?.[1].trim() || '';
}

function equipmentText(value, fields) {
  return (value || '').split('\n').slice(1).filter(line => line.trim()).map(line => {
    let start = 0;
    return Object.fromEntries(fields.map((field, index) => {
      if (index === fields.length - 1) return [field, line.slice(start).trim()];
      let end = start;
      let width = 0;
      while (end < line.length && width < (index === 0 ? 20 : 14)) {
        width += /[\x01-\x7e\uFF61-\uFF9F]/.test(line[end]) ? 1 : 2;
        end++;
      }
      const content = line.slice(start, end).trim();
      start = end;
      return [field, content];
    }));
  });
}

function fromText(original, edition) {
  const t = textLines(original);
  const ia = /いあきゃらテキスト|【基本情報】.*\n名前[:：]/u.test(t);
  const hokanjo = /■能力値■/.test(t) && /キャラクター名[:：]/.test(t);
  if (!ia && !hokanjo) throw new Error('対応するキャラクターシート形式を判別できませんでした。サイトのテキスト出力を全文貼り付けてください。');
  const is7 = /いあきゃらテキスト\s*[７7]版|新クトゥルフ神話TRPG/.test(t);
  const v = is7 ? 7 : ia ? 6 : edition;
  const heading = /^\s*【(基本情報|アイコン|能力値|技能値|武器|冒険の装備とその他の所持品|装備と所持品|収入と財産|バックストーリー|通過したシナリオ名|メモ|新たに得た知識・経験)】\s*$/gm;
  const headings = [...t.matchAll(heading)];
  const sections = Object.fromEntries(headings.map((x, i) => [x[1], t.slice(x.index + x[0].length, headings[i + 1]?.index).trim()]));
  const nameLine = extractField(t, ia ? '名前' : 'キャラクター名');
  const [name, reading] = ia ? nameParts(nameLine) : [nameLine, ''];
  const sheet = blank(v);
  Object.assign(sheet, { name, reading, occupation: extractField(t, '職業'), age: extractField(t, '年齢'), sex: extractField(t, '性別'),
    birthplace: extractField(t, '出身'), height: extractField(t, '身長'), weight: extractField(t, '体重'), hair: extractField(t, '髪の色'),
    eyes: extractField(t, '瞳の色'), skin: extractField(t, '肌の色'), tags: tags(extractField(t, 'タグ')),
    portrait: sections.アイコン?.match(/https?:\/\/[^\s]+/)?.[0], background: joinSections(sections.バックストーリー, sections.通過したシナリオ名),
    money: sections.収入と財産, memo: ia ? sections.メモ : t.match(/(?:^|\n)メモ[:：][ \t]*([\s\S]*?)(?=\n■簡易用■|$)/u)?.[1].trim(),
  });
  const statusMatch = (label, area) => area.normalize('NFKC').match(new RegExp(`^\\s*${label}\\s*:?\\s*(-?\\d+)?\\s*(?:/\\s*(-?\\d+))?`, 'm'));
  if (ia) {
    const area = sections.能力値 || '';
    for (const key of abilities) sheet.abilities[key] = number(statusMatch(key, area)?.[1]);
    for (const [key, label] of [['HP', 'HP'], ['MP', 'MP'], ['SAN', '(?:SAN|正気度)'], ['幸運', '(?:幸運|LUK)']]) {
      const m = statusMatch(label, area);
      sheet.status[key] = stat(m?.[1], m?.[2] ?? (key === 'SAN' ? null : m?.[1]));
    }
    const stats = area.normalize('NFKC');
    const currentSan = stats.match(/^(?:SAN|正気度)[ \t]*:?[ \t]*(-?\d+)[ \t]*\/[ \t]*(-?\d+)/m);
    if (currentSan) sheet.status.SAN = stat(currentSan[1], currentSan[2]);
    for (const [key, label] of [['idea', '(?:IDE|アイデア)'], ['knowledge', '知識'], ['move', '(?:MOV|移動率)'], ['build', '(?:BLD|ビルド)']]) sheet[key] = number(statusMatch(label, stats)?.[1]);
    sheet.damageBonus = stats.match(/^\s*(?:DB|ダメージボーナス)\s*:?\s*([^\s]+)/m)?.[1] || '';
    let group = 'その他';
    for (const line of (sections.技能値 || '').split('\n')) {
      if (/技能/.test(line) && /戦闘|探索|行動|交渉|知識/.test(line) && !/\d\s{2,}/.test(line)) group = groupName(line);
      const columns = line.trim().split(/\s{2,}/u);
      if (columns.length >= 7 && columns.slice(1, 7).every(x => number(x) != null)) {
        const [skill, value, base, occupation, interest, growth, other] = columns;
        sheet.skills.push({ name: skill, value, base, occupation, interest, growth, other, category: group });
      }
    }
    sheet.weapons = equipmentText(sections.武器, ['name', 'value', 'damage', 'range', 'attacks', 'ammo', 'hp', 'malfunction', 'detail']);
    sheet.possessions = equipmentText(sections.装備と所持品 || sections.冒険の装備とその他の所持品, ['name', 'price', 'count', 'total', 'detail']);
  } else {
    const simple = t.split('■簡易用■')[1] || '';
    const values = (t.match(/^=合計=\s*(.*)$/m)?.[1] || '').trim().split(/\s+/u);
    abilities.forEach((key, i) => { sheet.abilities[key] = number(simple.match(new RegExp(`\\b${key}[:：]\\s*(-?\\d+)`))?.[1] ?? values[i]); });
    for (const key of ['HP', 'MP', 'SAN']) {
      const m = statusMatch(key, t);
      sheet.status[key] = stat(m?.[1], m?.[2] ?? m?.[1]);
    }
    sheet.status.幸運 = stat(simple.match(/幸\s*運[:：]\s*(-?\d+)/u)?.[1]);
    sheet.damageBonus = extractField(t, 'ダメージボーナス');
    const skillText = t.split('■技能■')[1]?.split('■戦闘■')[0] || '';
    let group = 'その他';
    for (const line of skillText.split('\n')) {
      if (/^-+/.test(line)) group = groupName(line);
      for (const m of line.matchAll(/《([^》]+)》\s*(-?\d+)\s*[%％]/g)) sheet.skills.push({ name: m[1], value: m[2], category: group });
    }
  }
  if (!sheet.name && !Object.values(sheet.abilities).some(x => x != null)) throw new Error('シートに読み込める項目がありません。');
  return imported(sheet, ia ? 'iachara' : 'hokanjo', '', { text: t });
}

export function parseImport(text, edition = 6) {
  const t = textLines(text).trim();
  if (!t) throw new Error('ファイルかテキストを指定してください。');
  const cocEdition = Number(edition) === 7 ? 7 : 6;
  if (!/^[{[]/.test(t)) {
    if (edition === 'insane' || edition === 'dx3') throw new Error('このゲームは対応サイトの公開URLか、シート・ココフォリア駒のJSONを指定してください。');
    return [fromText(t, cocEdition)];
  }
  let raw;
  try { raw = JSON.parse(t); } catch { throw new Error('JSONの形式が正しくありません。'); }
  if (raw?.format === backupFormat && raw.version === 1 && Array.isArray(raw.sheets) && raw.sheets.every(s => s && typeof s === 'object' && typeof s.name === 'string')) return raw.sheets.map(normalize);
  if (raw?.kind === 'character' && raw.data && typeof raw.data === 'object') {
    return [parseExtraPiece(raw) ?? parseGamePiece(raw, edition) ?? parseExtraPiece(raw, edition) ?? fromPiece(raw, cocEdition)];
  }
  if (raw?.format === 'charash-character') {
    const sheets = fromCharashSheets(raw);
    if (!sheets.length) throw new Error('対応するキャラッシュのゲームシステムが含まれていません。');
    return sheets;
  }
  if (isInsaneWarehouse(raw)) return [fromInsaneWarehouse(raw)];
  if (isDxWarehouse(raw)) return [fromDxWarehouse(raw)];
  if (isDxYtsheet(raw)) return [fromDxYtsheet(raw)];
  if (raw?.base && raw.skills && raw.ninpou) return [fromShinobi(raw)];
  if (raw?.attribute && raw.characteristics && Array.isArray(raw.skills)) return [fromCharaeno(raw, 'mov' in raw.attribute || 'backstory' in raw ? 7 : 6)];
  if (raw?.game) return [fromHokanjo(raw)];
  if (raw?.profile || raw?.data?.data?.profile || raw?.data?.profile) return [fromIachara(raw)];
  throw new Error('対応するJSON形式を判別できませんでした。');
}

const setColumns = (out, fields, rows) => {
  for (const [field, key] of Object.entries(fields)) out[key] = rows.map(row => string(row[field]));
};

export function toHokanjo(sheet, includeMemo = false, defaults = {}) {
  const is7 = sheet.edition === 7;
  const out = { game: is7 ? 'coc7' : 'coc', data_title: sheet.name, pc_tags: sheet.tags.join(' '),
    SAN_Left: string(sheet.status.SAN.value), SAN_Max: string(sheet.status.SAN.max), Luck_Left: string(sheet.status.幸運.value),
    Luck_start: string(sheet.status.幸運.max), dmg_bonus: sheet.damageBonus, build_bonus: string(sheet.build),
    TK_Add: '0', V_works_param: '0',
    pc_making_memo: joinSections(sharedMemo(sheet, includeMemo), linesOf(sheet, { reading: 'ふりがな', residence: '住所', money: '所持金・資産' })),
    money: sheet.money.match(/^現金[:：]\s*([^\n]+)/m)?.[1] ?? '',
    debt: sheet.money.match(/^預金(?:・借金)?[:：]\s*([^\n]+)/m)?.[1] ?? '',
    money_lv: sheet.money.match(/^支出レベル[:：]\s*([^\n]+)/m)?.[1] ?? '',
  };
  for (const [field, key] of Object.entries(hokanjoProfile)) out[key] = sheet[field];
  const numbers = abilityOrder(sheet.edition).map(key => sheet.abilities[key]);
  const { SIZ, CON, POW, INT, EDU, DEX } = sheet.abilities;
  const hp = SIZ == null || CON == null ? 0 : is7 ? Math.floor((SIZ + CON) / 10) : Math.ceil((SIZ + CON) / 2);
  const mp = POW == null ? 0 : is7 ? Math.floor(POW / 5) : POW;
  const move = moveBase(sheet.abilities);
  const derived = is7 ? [[move, sheet.move], [hp, sheet.status.HP.value], [mp, sheet.status.MP.value]]
    : [[hp, sheet.status.HP.value], [mp, sheet.status.MP.value], [POW * 5, null], [INT * 5, sheet.idea], [POW * 5, sheet.status.幸運.value], [Math.min(EDU * 5, 99), sheet.knowledge]];
  numbers.forEach((value, index) => {
    for (const prefix of ['NA', 'NP', 'V_NA']) out[prefix + (index + 1)] = string(value);
    for (const prefix of ['NB', 'NS', 'NM']) out[prefix + (index + 1)] = '0';
  });
  derived.forEach(([base, value], i) => {
    const key = i + 9;
    out['NA' + key] = string(base);
    out['NP' + key] = string(value ?? base);
    out['NS' + key] = string(value == null ? 0 : value - base);
    out['NM' + key] = '0';
    out['NB' + key] = '0';
  });
  setColumns(out, hokanjoWeapons, sheet.weapons);
  setColumns(out, hokanjoItems, sheet.possessions);
  if (is7) {
    const rows = sheet.skills.map(skill => {
      const [name, part] = nameParts(skill.name);
      return { ...allocate(skill), name, part, value: skill.value ?? '', category: [1, 2, 4, 5, 6, 0][categories.indexOf(skill.category)], type: 0, checked: '' };
    });
    setColumns(out, { name: 'SKAN', part: 'SKAM', base: 'SKAD', occupation: 'SKAS', interest: 'SKAK', growth: 'SKAA', other: 'SKAO', value: 'SKAP', category: 'SKLN', type: 'SKTP', checked: 'SKAU' }, rows);
    out.SAN_start = string(POW);
  } else {
    for (const field of Object.values(specialties)) out[field] = '';
    const used = new Set();
    for (const [letter, names] of Object.entries(hokanjoGroups)) {
      const prefix = `T${letter}A`;
      const rows = names.map((name, index) => {
        const fixedKey = skillKey(name);
        const skillIndex = sheet.skills.findIndex((skill, i) => {
          const [base] = nameParts(skill.name);
          return !used.has(i) && (skillKey(skill.name) === fixedKey || specialties[name] && skillKey(base) === fixedKey);
        });
      const defaultValue = index === 0 && letter === 'B' ? (DEX ?? 0) * 2 : index === 4 && letter === 'C' ? (EDU ?? 0) * 5
        : defaults[prefix + 'D']?.[index] ?? defaultSixth[letter][index];
        if (skillIndex < 0) return { ...allocate({}, defaultValue), value: defaultValue, checked: '' };
        used.add(skillIndex);
        const skill = sheet.skills[skillIndex];
        if (specialties[name]) out[specialties[name]] = nameParts(skill.name)[1];
        return { ...allocate(skill, defaultValue), value: skill.value, checked: '' };
      });
      const additional = sheet.skills.flatMap((skill, i) => {
        const group = ['B', 'F', 'A', 'C', 'K', 'K'][categories.indexOf(skill.category)];
        const fixedElsewhere = Object.values(hokanjoGroups).flat().some(name => skillKey(name) === skillKey(skill.name));
        return group === letter && !used.has(i) && !fixedElsewhere ? [{ ...allocate(skill), name: skill.name, value: skill.value, checked: '' }] : [];
      });
      setColumns(out, { base: prefix + 'D', occupation: prefix + 'S', interest: prefix + 'K', growth: prefix + 'A', other: prefix + 'O', value: prefix + 'P', checked: prefix + 'U' }, [...rows, ...additional]);
      out[prefix + 'Name'] = additional.map(row => row.name);
    }
  }
  return out;
}

export function toCharaenoTransfer(sheet, includeMemo = false) {
  // Charaeno's 保管所 importer recalculates fixed initial skill values.
  const adjusted = structuredClone(sheet);
  if (sheet.edition === 7) {
    for (const skill of adjusted.skills) {
      const [base] = nameParts(skill.name);
      const key = skillKey(skill.name);
      let fixed = seventhBases.get(key) ?? seventhBases.get(skillKey(base));
      if (base === '回避') fixed = Math.floor((sheet.abilities.DEX ?? 0) / 2);
      if (base === '母国語') fixed = sheet.abilities.EDU ?? 0;
      if (fixed != null && skill.value != null) skill.base = fixed;
    }
  }
  const data = toHokanjo(adjusted, includeMemo);
  if (sheet.edition === 6) {
    const fixed = [
      ['TBA', 0, Math.min((sheet.abilities.DEX ?? 0) * 2, 99)],
      ['TCA', 4, Math.min((sheet.abilities.EDU ?? 0) * 5, 99)],
    ];
    for (const [prefix, index, base] of fixed) {
      data[prefix + 'O'][index] = string(Number(data[prefix + 'O'][index]) + Number(data[prefix + 'D'][index]) - base);
    }
  }
  return data;
}

export function toIachara(sheet, base, includeMemo = false) {
  const data = structuredClone(base);
  const edition = sheet.edition;
  const { POW, SIZ, CON, INT, EDU, DEX } = sheet.abilities;
  Object.assign(data.profile, {
    name: sheet.name, furi: sheet.reading, profession: sheet.occupation, age: sheet.age, sex: sheet.sex, from: sheet.birthplace,
    height: sheet.height, weight: sheet.weight, hairColor: sheet.hair, eyeColor: sheet.eyes, skinColor: sheet.skin,
    isLost: sheet.state === 'lost', tag: sheet.tags.join(' '),
  });
  for (const key of abilities) {
    const name = key.toLowerCase();
    if (sheet.abilities[key] != null) data.abilities[name] = { ...data.abilities[name], value: sheet.abilities[key], fixedDiff: 0, tmpFixedDiff: 0 };
  }
  const hp = edition === 6 ? Math.ceil((SIZ + CON) / 2) : Math.floor((SIZ + CON) / 10);
  const mp = edition === 6 ? POW : Math.floor(POW / 5);
  for (const [kind, value, derived] of [
    ['hp', sheet.status.HP.value, hp], ['mp', sheet.status.MP.value, mp], ['ide', sheet.idea, INT * (edition === 6 ? 5 : 1)],
    ['know', sheet.knowledge, EDU * (edition === 6 ? 5 : 1)], ['luck', sheet.status.幸運.value, POW * 5],
  ]) {
    if (value == null || !data.abilities[kind]) continue;
    if (kind === 'luck' && edition === 7) data.abilities[kind] = { ...data.abilities[kind], value, fixedDiff: 0, tmpFixedDiff: 0 };
    else data.abilities[kind] = { ...data.abilities[kind], fixedDiff: value - derived, tmpFixedDiff: 0 };
  }
  if (sheet.status.SAN.value != null) data.abilities.sanCurrent = sheet.status.SAN.value;
  if (sheet.damageBonus) data.abilities.userDB = sheet.damageBonus;
  if (edition === 7 && sheet.move != null) {
    data.abilities.userMOV = sheet.move - moveBase(sheet.abilities);
  }
  const remaining = [...sheet.skills];
  for (const group of iaGroups) {
    data[group] ??= { static: [], additional: [] };
    for (const row of list(data[group].static)) {
      const index = remaining.findIndex(skill => {
        const [baseName] = nameParts(skill.name);
        return skillKey(skill.name) === skillKey(addPart(row.name, row.additionalName))
          || skillKey(row.name) === skillKey(baseName) && (specialties[baseName] || !row.additionalName && /^(運転|近接戦闘|射撃|科学|芸術|製作|サバイバル|母国語|ほかの言語|操縦)/.test(baseName));
      });
      if (index < 0) continue;
      const [skill] = remaining.splice(index, 1);
      const [, part] = nameParts(skill.name);
      const derived = row.name === '回避' ? edition === 6 ? DEX * 2 : Math.floor(DEX / 2) : row.name === '母国語' ? EDU * (edition === 6 ? 5 : 1) : null;
      const points = allocate({ ...skill, base: derived ?? number(row.defaultPoint) ?? skill.base }, row.defaultPoint);
      Object.assign(row, { additionalName: part || row.additionalName || '', professionPoint: points.occupation, interestPoint: points.interest, growthPoint: points.growth, otherPoint: points.other });
    }
  }
  iaGroups.forEach((group, index) => {
    const custom = remaining.filter(skill => (categories.indexOf(skill.category) % iaGroups.length) === index);
    if (!custom.length) return;
    data[group].additional = custom.map((skill, id) => {
      const points = allocate(skill);
      return { id: id + 1, name: skill.name, additionalName: '', isGrow: false, defaultPoint: points.base,
        professionPoint: points.occupation, interestPoint: points.interest, growthPoint: points.growth, otherPoint: points.other };
    });
  });
  if (sheet.weapons.length) data.battle = sheet.weapons.map((row, index) => ({
    id: index + 1, name: row.name, probability: row.value, damage: row.damage, range: row.range,
    time: row.attacks, ammoAmount: row.ammo, endurance: row.hp, failure: row.malfunction, detail: row.detail,
  }));
  if (sheet.possessions.length) {
    const belongings = sheet.possessions.map((row, index) => ({
      id: index + 1, name: row.name, quantity: row.count, unitPrice: row.price, detail: row.detail,
      price: number(row.price) != null && number(row.count) != null ? string(number(row.price) * number(row.count)) : '',
    }));
    if (edition === 6 && data.money && 'belongings' in data.money) data.money.belongings = belongings;
    else data.belongings = belongings;
  }
  data.memo = joinSections(sharedMemo(sheet, includeMemo), linesOf(sheet, { residence: '住所', money: '所持金・資産' }));
  return data;
}
