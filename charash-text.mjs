import { fromCharash } from './public/game-formats.mjs';
import { emoAbilities, emoSkillDefaults } from './public/game-rules.mjs';
import { number } from './public/model.mjs';

const trimmed = value => value.normalize('NFKC').trim();
const yes = value => /^(?:はい|yes|true|○|有|あり)$/i.test(value ?? '');
const systemHeading = /^(?:エモクロア(?:TRPG)?|ガイアケア(?:TRPG)?|クトゥルフ[67]版|10_st.*|オリジナル.*)$/u;

export function isCharashText(text) {
  return /^\uFEFF?キャラッシュテキスト\s+v\d+\s*(?:\r?\n|$)/iu.test(text.trimStart());
}

function cells(text, delimiter, nextLine) {
  const fields = [];
  let field = '';
  let inQuotes = false;
  let quoted = false;
  let ended = false;
  for (;;) {
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === '\\' && ['\\', '"', '|', 'n'].includes(text[i + 1])) {
        const next = text[++i];
        field += next === 'n' ? '\n' : next;
      } else if (char === '"' && inQuotes) {
        inQuotes = false;
        ended = true;
      } else if (char === '"' && !field.trim() && !quoted) {
        inQuotes = quoted = true;
        field = '';
      } else if (char === delimiter && !inQuotes) {
        fields.push(quoted ? field : field.trim());
        field = '';
        quoted = ended = false;
      } else if (!(ended && /\s/.test(char))) {
        field += char;
      }
    }
    if (!inQuotes) break;
    text = nextLine();
    if (text == null) throw new Error('キャラッシュテキストの引用符が閉じられていません。');
    field += '\n';
  }
  fields.push(quoted ? field : field.trim());
  return fields;
}

function sections(lines) {
  const result = [];
  let domain = 'header';
  let current = { domain, name: '', lines: [], blocks: [] };
  result.push(current);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^---(?:\s+\S+)?\s*$/.test(line)) {
      const body = [];
      for (i++; i < lines.length && !/^---\s*$/.test(lines[i]); i++) body.push(lines[i].replace(/^\\(?=\\*---\s*$)/, ''));
      if (i === lines.length) throw new Error('キャラッシュテキストの長文欄が閉じられていません。');
      const title = /^【(.*)】\s*$/.exec(body[0] ?? '');
      current.blocks.push({ title: title?.[1] ?? '', body: (title ? body.slice(1) : body).join('\n').trim() });
      continue;
    }
    const heading = /^\s*【([^】]+)】\s*$/.exec(line);
    if (heading) {
      const name = trimmed(heading[1]);
      if (name === '共通情報' || systemHeading.test(name)) domain = name;
      current = { domain, name, lines: [], blocks: [] };
      result.push(current);
      continue;
    }
    const isRow = /^\s*\|/.test(line);
    const pair = !isRow && /^([^:：]+)[:：](.*)$/u.exec(line);
    if (isRow || pair) {
      const delimiter = isRow ? '|' : undefined;
      const fields = cells(isRow ? line : pair[2], delimiter, () => lines[++i]);
      current.lines.push(isRow ? fields.slice(1, -1) : { key: trimmed(pair[1]), value: fields[0] });
    } else current.lines.push(line.trim());
  }
  return result;
}

const pairs = sections => new Map(sections.flatMap(section =>
  section.lines.filter(row => row && typeof row === 'object' && !Array.isArray(row)).map(row => [row.key, row.value])));
const paragraph = (part, names) => part.filter(section => names.includes(section.name)).flatMap(section => section.blocks);
const asText = blocks => blocks.map(row => [row.title, row.body].filter(Boolean).join('\n')).filter(Boolean).join('\n\n');
function table(part, name) {
  const result = [];
  for (const section of part.filter(section => section.name === name)) {
    let header;
    for (const row of section.lines) {
      if (typeof row === 'string' && row.startsWith('［')) { header = undefined; continue; }
      if (!Array.isArray(row)) continue;
      if (!header) header = row.map(trimmed);
      else if (row.length === header.length) result.push(new Map(header.map((key, index) => [key, row[index]])));
    }
  }
  return result;
}

export function charashTextHasEmoklore(text) {
  return /^\s*【エモクロア(?:TRPG)?】\s*$/mu.test(text);
}

export function fromCharashText(text) {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trimStart().split('\n');
  if (!/^キャラッシュテキスト\s+v[12]\s*$/i.test(lines[0])) throw new Error('キャラッシュテキストのv1またはv2を指定してください。');
  const all = sections(lines);
  const common = all.filter(section => section.domain === '共通情報');
  const emo = all.filter(section => section.domain === 'エモクロア' || section.domain === 'エモクロアTRPG');
  if (!emo.length) throw new Error('キャラッシュテキストにエモクロアのデータがありません。');
  const profile = pairs(common.filter(section => section.name === '基本情報'));
  const ability = pairs(emo.filter(section => section.name === '能力値'));
  const feelings = pairs(emo.filter(section => section.name === '共鳴感情'));
  const map = Object.fromEntries(Object.entries(emoAbilities).map(([key, label]) => [label, key]));
  const defaults = new Map(emoSkillDefaults().map(row => [row.name, row]));
  const parseValue = value => number(value?.replace(/\s*[@＠]自動\s*$/, ''));
  const item = row => ({ name: row.get('名前') || row.get('名称'), quantity: row.get('個数'), note: row.get('備考') });
  const tags = common.filter(section => section.name === 'タグ').flatMap(section => section.lines.filter(line => typeof line === 'string' && line));
  const token = pairs(all.filter(section => section.domain === 'header')).get('キャラクターID');
  const multiLineProfile = ['外見的特徴', '性格', '経歴', '関係ある人々'].flatMap(key => profile.get(key) ? [key + '：' + profile.get(key)] : []);
  const raw = {
    format: 'charash-character', formatVersion: 1,
    ...(token ? { charash: { sourceToken: token } } : {}),
    profile: {
      name: profile.get('名前'), nameKana: profile.get('なまえ(かな)'), occupation: profile.get('職業'),
      age: { value: profile.get('年齢(参照用)') || profile.get('年齢') }, gender: profile.get('性別'), origin: profile.get('出身'),
      height: profile.get('身長'), weight: profile.get('体重'), hairColor: profile.get('髪の色'), eyeColor: profile.get('瞳の色'),
      lost: yes(profile.get('ロスト')), tags, background: multiLineProfile.join('\n\n'),
      memos: paragraph(common, ['共通メモ']), items: table(common, '共通の所持品').map(item),
    },
    systems: { emoklore: {
      abilities: Object.fromEntries(Object.entries(emoAbilities).map(([key, label]) => [key, { value: parseValue(ability.get(label)) }])),
      derived: { hp: { value: parseValue(ability.get('HP')) }, mp: { value: parseValue(ability.get('MP')) } },
      points: { ability: { bonus: number(ability.get('能力値追加ポイント')) }, skill: { bonus: number(ability.get('技能追加ポイント')) } },
      resonance: {
        level: { permanent: number(ability.get('共鳴の永続上昇')) },
        emotions: { surface: feelings.get('表'), hidden: feelings.get('裏'), roots: feelings.get('ルーツ') },
      },
      skills: table(emo, '技能').flatMap(row => {
        const label = row.get('技能名');
        if (!label) return [];
        const custom = /^独自技能\s*[:：]/.test(label);
        const split = label.replace(/^独自技能\s*[:：]\s*/, '').match(/^(.+?)[(（]([^()（）]+)[)）]$/u);
        const name = split?.[1].trim() ?? label.replace(/^独自技能\s*[:：]\s*/, '');
        const known = custom ? null : defaults.get(name);
        const ref = trimmed(row.get('参照能力') || '');
        const explicit = Object.hasOwn(map, ref) ? map[ref] : '';
        return [{ ...known, name, specialty: split?.[2] ?? '', marker: known?.marker ?? 'custom',
          level: number(row.get('レベル')) ?? 0, ability: explicit || known?.ability || '', abilityAuto: !explicit,
          value: number(row.get('判定値(参照用)')) }];
      }),
      echoes: table(emo, '残響').map(row => ({ scenario: row.get('シナリオ名'), emotion: row.get('感情'), consumed: yes(row.get('消費済み')) })),
      weapons: table(emo, '武器').map(row => ({ ...item(row), damage: row.get('ダメージ'), range: row.get('射程'), attacks: row.get('攻撃回数'), ammo: row.get('装弾数') })),
      items: table(emo, 'システム別の所持品').map(item), systemMemos: paragraph(emo, ['システム別メモ']),
      palette: paragraph(emo, ['チャットパレット(編集保存分)']).map(row => row.body).join('\n'),
    } },
  };
  const sheet = fromCharash(raw);
  if (!sheet.name) throw new Error('キャラッシュテキストの基本情報に名前がありません。');
  sheet.privateMemo = asText(paragraph(common, ['ネタバレ用メモ']));
  sheet.source.original = { text };
  return sheet;
}
