import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, ccfolia, cocFigures, normalize, rollCocBase } from '../public/model.mjs';
import { fromCharaeno, fromHokanjo, fromIachara, parseImport, toCharaenoTransfer, toHokanjo, toIachara } from '../public/formats.mjs';
import { sourceAddress } from '../bridge.mjs';

function sample(edition) {
  return normalize({
    ...blank(edition), name: 'テスト探索者', occupation: '調査員',
    abilities: { STR: 12, DEX: 13, POW: 14, EDU: 12, APP: 9 },
    status: { SAN: { value: 0, max: 97 }, HP: { value: 8, max: 10 } },
    skills: [{ name: '目星', category: '探索', value: 71 }, { name: '古文書', category: '知識', value: 34 }],
    possessions: [{ name: '手帳', count: '1' }], weapons: [{ name: '棒', damage: '1D4+DB' }],
    memo: '公開候補', privateMemo: 'ローカル専用',
  });
}

test('駒JSONは版ごとの判定と現在値を含み、秘匿メモを含めない', () => {
  for (const edition of [6, 7]) {
    const sheet = sample(edition);
    const piece = ccfolia(sheet, true);
    assert.equal(piece.data.name, sheet.name);
    assert.equal(piece.data.memo, sheet.memo);
    assert.doesNotMatch(JSON.stringify(piece), /ローカル専用/);
    assert.match(piece.data.commands, edition === 6 ? /CCB<=65 DEX×5/ : /CC<=13 DEX/);
    assert.match(piece.data.commands, /1D4\+\{DB\} 棒/);
    const [restored] = parseImport(JSON.stringify(piece));
    assert.equal(restored.edition, edition);
    assert.equal(restored.status.SAN.value, 0);
    assert.equal(restored.skills[0].value, 71);
  }
});

test('チャットパレットのテンプレートは生成行を組み替え、駒のほかのデータを維持する', () => {
  const sheet = { ...sample(6), palette: '1D100 追加ロール' };
  const standard = ccfolia(sheet, true).data;
  const customised = ccfolia(sheet, true, {
    layout: '【{{キャラクター名}}】\n{{技能判定}}\n{{追加パレット}}', line: '{{判定式}} 《{{項目名}}》',
  }).data;
  assert.equal(customised.commands, '【テスト探索者】\nCCB<=71 《目星》\nCCB<=34 《古文書》\n1D100 追加ロール');
  assert.deepEqual({ ...customised, commands: standard.commands }, standard);
});

test('キャラクター保管所の両版で能力値の並びと追加技能を維持する', () => {
  for (const edition of [6, 7]) {
    const sheet = sample(edition);
    const out = toHokanjo(sheet, true);
    const restored = fromHokanjo(out);
    assert.equal(restored.edition, edition);
    assert.deepEqual(restored.abilities, sheet.abilities);
    assert.equal(restored.status.HP.value, 8);
    assert.equal(restored.status.SAN.value, 0);
    assert.equal(restored.skills.find(row => row.name === '目星').value, 71);
    assert.equal(restored.skills.find(row => row.name === '古文書').value, 34);
    assert.equal(restored.possessions[0].name, '手帳');
  }
});

test('Charaenoへの受け渡しでは7版の固定初期値を差し引く', () => {
  const transfer = toCharaenoTransfer(sample(7));
  assert.deepEqual(transfer.SKAN, ['目星', '古文書']);
  assert.deepEqual(transfer.SKAD, ['25', '0']);
  assert.deepEqual(transfer.SKAO, ['46', '34']);
  const sheet = fromCharaeno({
    name: 'テスト探索者', characteristics: { dex: 65 }, attribute: { san: { value: 0, max: 99 } },
    skills: [{ name: '目星', value: 71 }], backstory: [{ name: '信念', entries: [{ text: '記録する', keyConnection: true }] }],
  }, 7);
  assert.equal(sheet.abilities.DEX, 65);
  assert.equal(sheet.status.SAN.value, 0);
  assert.match(sheet.background, /信念 ★：記録する/);
});

test('いあきゃらの下書きはサイト側の所有者情報を維持する', () => {
  const base = {
    version: '6th', profile: { name: '', externalProfiles: [] }, metadata: { authorId: 'test-owner' },
    abilities: { dex: { value: 9 }, hp: { fixedDiff: 0 } },
    searchSkills: { static: [{ name: '目星', defaultPoint: 25 }], additional: [] },
  };
  const out = toIachara(sample(6), base);
  const sheet = fromIachara(out);
  assert.equal(out.metadata.authorId, 'test-owner');
  assert.equal(base.profile.name, '');
  assert.equal(sheet.abilities.DEX, 13);
  assert.equal(sheet.skills.find(row => row.name === '目星').value, 71);
  assert.equal(sheet.status.SAN.value, 0);
});

test('クラシック版は補正を反映して派生値を計算し、旧シートの記録値を維持する', () => {
  const existing = normalize({ edition: 6, abilities: { STR: 12, SIZ: 13, CON: 12, POW: 11, INT: 14, EDU: 12 },
    status: { HP: { value: 8, max: 13 }, SAN: { value: 0, max: 96 } }, move: 8, build: 2 });
  existing.coc.increase.CON = 2;
  existing.coc.temporary.POW = -1;
  existing.coc.increase.HP = 1;
  const sheet = normalize(existing);
  assert.deepEqual(sheet.status.HP, { value: 8, max: 15 });
  assert.deepEqual(sheet.status.MP, { value: 10, max: 10 });
  assert.deepEqual(sheet.status.SAN, { value: 0, max: 96 });
  assert.equal(cocFigures(sheet).scores.SAN, 50);
  assert.equal(sheet.status.幸運.value, 50);
  assert.equal(sheet.idea, 70);
  assert.equal(sheet.knowledge, 60);
  assert.equal(sheet.damageBonus, '+1D4');
  assert.equal(sheet.move, null);
  assert.equal(sheet.build, null);
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(sheet))), sheet);
});

test('能力値の一括ロールは版ごとのEDU・幸運とダイス式を使う', () => {
  const six = rollCocBase(6, () => 0);
  assert.deepEqual(six, { STR: 3, CON: 3, POW: 3, DEX: 3, APP: 3, SIZ: 8, INT: 8, EDU: 6 });
  assert.equal(rollCocBase(6, () => 0.999).EDU, 21);
  let dice = 0;
  const seven = rollCocBase(7, () => ++dice <= 21 ? 0 : 0.999);
  assert.deepEqual(seven, { STR: 15, CON: 15, POW: 15, DEX: 15, APP: 15, SIZ: 40, INT: 40, EDU: 40, luck: 90 });
  assert.equal(dice, 24);
});

test('新版の能力値補正とMOV補正はいあきゃら形式で往復する', () => {
  const raw = { version: '7th', profile: { name: '探索者' }, abilities: {
    str: { value: 75 }, con: { value: 70 }, pow: { value: 60 }, dex: { value: 70 }, siz: { value: 80 }, int: { value: 65 },
    edu: { value: 65, fixedDiff: 2 }, luck: { value: 85, fixedDiff: -12 }, hp: { fixedDiff: 2, tmpFixedDiff: -1 },
    san: { fixedDiff: 3, tmpFixedDiff: -2 }, sanCurrent: 67, userMOV: 2,
  }, knowledgeSkills: { static: [{ name: 'クトゥルフ神話', defaultPoint: 0, growthPoint: 4 }] } };
  const sheet = fromIachara(raw);
  const figures = cocFigures(sheet);
  assert.equal(figures.base.knowledge, 67);
  assert.equal(figures.base.HP, 15);
  assert.equal(figures.scores.HP, 16);
  assert.equal(figures.scores.SAN, 61);
  assert.equal(figures.sanityThreshold, 53);
  assert.equal(sheet.status.SAN.max, 95);
  assert.equal(sheet.status.幸運.value, 73);
  assert.equal(figures.moveBase, 7);
  assert.equal(sheet.move, 9);
  assert.equal(sheet.build, 1);
  assert.equal(sheet.damageBonus, '+1D4');

  const out = toIachara(sheet, raw);
  assert.deepEqual(out.abilities.edu, { value: 65, fixedDiff: 2, tmpFixedDiff: 0 });
  assert.deepEqual(out.abilities.hp, { fixedDiff: 2, tmpFixedDiff: -1 });
  assert.deepEqual(out.abilities.san, { fixedDiff: 3, tmpFixedDiff: -2 });
  assert.equal(out.abilities.userMOV, 2);
  const reimported = fromIachara(out);
  assert.deepEqual(cocFigures(reimported).scores, figures.scores);
  assert.equal(reimported.move, sheet.move);
});

test('TXTから版、正気度の現在値、技能の配分を読み込む', () => {
  const text = [
    'いあきゃらテキスト 7版 v2.0.1', '【基本情報】', '名前: 名称 (めいしょう)', '職業: 記者',
    '【能力値】', 'DEX     55     50      7      -2', '正気度      50      50       0       0', '正気度 0 / 99',
    '【技能値】', '探索技能', '目星     70      25      45      0       0       0',
    '【メモ】', 'テスト用メモ',
  ].join('\r\n');
  const [sheet] = parseImport(text);
  assert.equal(sheet.edition, 7);
  assert.equal(sheet.reading, 'めいしょう');
  assert.equal(sheet.abilities.DEX, 55);
  assert.equal(sheet.coc.base.DEX, 50);
  assert.equal(sheet.coc.increase.DEX, 7);
  assert.equal(sheet.coc.temporary.DEX, -2);
  assert.deepEqual(sheet.status.SAN, { value: 0, max: 99 });
  assert.deepEqual(sheet.skills[0], { name: '目星', category: '探索', value: 70, base: 25, occupation: 45, interest: 0, growth: 0, other: 0 });
});

test('URL取り込みは対象サイトの正規の読み出し先を使う', () => {
  assert.equal(sourceAddress('https://iachara.com/char/123/view').api, 'https://apiv3.iachara.com/v3/charasheet/123');
  assert.equal(sourceAddress('https://charaeno.sakasin.net/7th/abcdefghijklmnopqrstu').api, 'https://charaeno.com/api/v1/7th/abcdefghijklmnopqrstu/summary');
  assert.throws(() => sourceAddress('https://iachara.com@example.com/view/123'));
  assert.throws(() => sourceAddress('http://127.0.0.1:4480/api/library'));
});
