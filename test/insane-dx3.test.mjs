import assert from 'node:assert/strict';
import test from 'node:test';
import { sourceAddress } from '../bridge.mjs';
import { fromInsaneWarehouse, toExtraWarehouse } from '../public/extra-formats.mjs';
import { parseImport } from '../public/formats.mjs';
import { backupFormat, blank, ccfolia, normalize } from '../public/model.mjs';
import { ruleKey } from '../public/game-rules.mjs';

const parse = raw => parseImport(JSON.stringify(raw))[0];

test('インセインの特技と状態を保存し、秘密・狂気・秘匿特技を外部出力から除く', () => {
  const cell = 'skills.row2.name1';
  const sheet = fromInsaneWarehouse({
    base: { name: 'テスト逢魔人', cover: '記者' }, basicformat: '1',
    hitpoint: { value: '4', max: '6' }, sanepoint: { value: '5', max: '6' },
    learned: [{ id: cell }, { id: 'skills.row1.name0', name: '秘匿特技の例', hiddenSkill: '1' }],
    ability: [{ name: '架空の能力', targetSkill: '観察' }], skills: { b: '1' },
    scenario: { mission: '調査' }, secret: { scenario: { secret: 'テスト用の秘密' } },
    insane: [{ name: '狂気の例', trigger: 'テスト条件', explain: 'テスト説明' }],
  }, 'https://character-sheets.appspot.com/insane/edit.html?key=abcdefghijklmnopqrstu', { [cell]: '観察' });
  assert.equal(ruleKey(sheet), 'insane');
  assert.equal(sheet.insane.talents[0].name, '観察');
  assert.equal(sheet.insane.talents[0].cell, cell);
  assert.equal(sheet.insane.gaps.b, '1');
  assert.equal(sheet.insane.madness[0].name, '狂気の例');
  assert.equal(sheet.privateMemo, 'テスト用の秘密');
  const backup = parse({ format: backupFormat, version: 1, sheets: [sheet] });
  assert.deepEqual(backup, sheet);
  const piece = ccfolia(sheet, true);
  assert.match(piece.data.commands, /2D6>=5 《観察》/);
  assert.deepEqual(piece.data.status.find(row => row.label === '生命力'), { label: '生命力', value: 4, max: 6 });
  const warehouse = toExtraWarehouse(sheet, true);
  for (const output of [piece, warehouse]) assert.doesNotMatch(JSON.stringify(output), /秘匿特技の例|テスト用の秘密|狂気の例/);
  assert.equal(parse(piece).system, 'insane');
  assert.equal(parse(warehouse).insane.talents[0].name, '観察');
});

test('ダブルクロスの能力値・エフェクト・ロイスを倉庫形式から往復する', () => {
  const sheet = parse({
    base: { name: 'テストエージェント', zodiac: 'テストコード', syndromes: { primary: { syndrome: '12' } } },
    baseAbility: { body: { total: '2' }, sense: { total: '4' }, mind: { total: '3' }, society: { total: '1' } },
    subAbility: { hp: { total: '27' }, erotion: { total: '32' }, action: { total: '11' } },
    skills: { sha: { A: '1', D: '2' }, B: [{ name4: '組織', lv4: '2' }] },
    arts: [{ name: '架空のエフェクト', level: '2', cost: '3' }],
    lois: [{ name: 'テスト人物', Pfeel: '信頼', Pemotion: '1' }],
  });
  assert.equal(ruleKey(sheet), 'dx3');
  assert.deepEqual(sheet.abilities, { body: 2, sense: 4, mind: 3, social: 1 });
  assert.equal(sheet.dx3.powers[0].cost, '3');
  assert.equal(sheet.dx3.relationships[0].expressed, 'P');
  const roundTrip = parse(toExtraWarehouse(sheet));
  assert.deepEqual(roundTrip.dx3.talents, sheet.dx3.talents);
  assert.equal(roundTrip.dx3.syndrome1, '12');
  const piece = ccfolia(sheet);
  assert.equal(piece.data.initiative, 11);
  assert.match(piece.data.commands, /\(\{感覚\}\+\{侵蝕D\}\)DX\+3@\{C値\} 《射撃》/);
  assert.equal(parse(piece).dx3.initiative, '11');
});

test('ダブルクロスの保管所・ゆとシート形式を識別する', () => {
  const hokanjo = parse({ game: 'dx3', pc_name: '保管所テスト', NP1: '3', NP5: '28', NP7: '7',
    effect_name: ['架空の効果'], effect_lv: ['2'], roice_name: ['相棒'], roice_pos: ['信頼'] });
  assert.equal(hokanjo.system, 'dx3');
  assert.equal(hokanjo.status.HP.max, 28);
  assert.equal(hokanjo.dx3.relationships[0].positive, '信頼');
  const ytsheet = parse({ result: 'OK', characterName: 'ゆとシートテスト', sttTotalBody: '4', sttTotalSocial: '2',
    baseEncroach: '31', effect1Name: '架空の効果', effect1Lv: '1', skillInfo1Name: 'テスト情報', skillTotalInfo1: '3' });
  assert.equal(ytsheet.source.kind, 'ytsheet');
  assert.equal(ytsheet.dx3.talents.find(row => row.name === '情報：テスト情報').value, '3');
  assert.equal(ytsheet.status.侵蝕率.value, 31);
  assert.equal(normalize({ ...blank(7), edition: 7 }).system, 'coc');
});

test('新しい公開シートURLを正規化し、パスワードや任意の取得先を渡さない', () => {
  const key = 'abcdefghijklmnopqrstu';
  assert.deepEqual(sourceAddress('https://pbx.character-sheets.appspot.com/insane/edit.html?key=' + key + '&password=test'), {
    kind: 'insane', url: 'https://character-sheets.appspot.com/insane/edit.html?key=' + key,
    api: 'https://character-sheets.appspot.com/insane/display?key=' + key + '&ajax=1',
  });
  assert.equal(sourceAddress('https://character-sheets.appspot.com/dx3/display?key=' + key).kind, 'dx3');
  assert.equal(sourceAddress('https://yutorize.work/ytsheet/dx3rd/?id=Example').api, 'https://yutorize.work/ytsheet/dx3rd/?id=Example&mode=json');
  assert.throws(() => sourceAddress('https://yutorize.work.example.org/ytsheet/dx3rd/?id=Example'));
});
