import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { importCharashZip } from '../archive-import.mjs';
import { fromCharashText, isCharashText } from '../charash-text.mjs';
import { fromCharash } from '../public/game-formats.mjs';
import { ccfolia } from '../public/model.mjs';

const textSheet = (version, name) => `キャラッシュテキスト v${version}
キャラクターID: Example123
【共通情報】
【基本情報】
名前: ${name}
なまえ（かな）: てすと
職業: 調査員
【タグ】
確認用
【ネタバレ用メモ】
--- memo1
【秘匿】
公開しないテスト本文
---
【共通の所持品】
| 名前 | 個数 | 備考 |
| 記録用端末 | 1 | "備考\\|区切り
追加の一行" |
【エモクロア】
【能力値】
身体: 4
運勢: 2
HP: 15 @自動
MP: 6
共鳴の永続上昇: 2
【共鳴感情】
表: 試験感情
【技能】
［特殊技能］
| 技能名 | レベル | 参照能力 | 判定値（参照用） |
| 独自技能：調査テスト（野外） | 2 | 身体 | 7 |
【残響】
| シナリオ名 | 感情 | 消費済み |
| 検証用 | 期待 | はい |
【武器】
| 名称 | 個数 | 備考 | ダメージ | 射程 |
| 架空の装備 | 1 | 試験用 | 1D6 | 至近 |
【システム別メモ】
---
【公開メモ】
公開テスト本文
---
【チャットパレット（編集保存分）】
---
【パレット】
2DM<=7 調査
---
`;

test('キャラッシュTXT v1・v2から、エモクロアの技能・共鳴・装備と秘匿メモを取り込む', () => {
  for (const version of [1, 2]) {
    const text = '\uFEFF' + textSheet(version, 'テスト共鳴者').replaceAll('\n', '\r\n');
    assert.equal(isCharashText(text), true);
    const sheet = fromCharashText(text);
    assert.equal(sheet.name, 'テスト共鳴者');
    assert.equal(sheet.system, 'emoklore');
    assert.equal(sheet.skills[0].specialty, '野外');
    assert.equal(sheet.skills[0].target, 7);
    assert.equal(sheet.possessions[0].detail, '備考|区切り\n追加の一行');
    assert.equal(sheet.weapons[0].damage, '1D6');
    assert.equal(sheet.status.HP.value, 15);
    assert.equal(sheet.emoklore.permanent, 2);
    assert.equal(sheet.emoklore.echoes[0].consumed, true);
    assert.match(sheet.privateMemo, /公開しないテスト本文/);
    assert.doesNotMatch(JSON.stringify(ccfolia(sheet, true)), /公開しないテスト本文/);
    assert.match(ccfolia(sheet, true).data.memo, /公開テスト本文/);
    assert.match(sheet.palette, /2DM<=7/);
  }
});

test('キャラッシュで複数選択して書き出したTXTのZIPからエモクロアだけを取り込む', () => {
  const archive = zipSync({
    'one/one.txt': strToU8(textSheet(1, '一人目')),
    'two.txt': strToU8(textSheet(2, '二人目')),
    'other.txt': strToU8('キャラッシュテキスト v2\n【共通情報】\n【基本情報】\n名前: その他\n【クトゥルフ6版】\n'),
    'README.txt': strToU8('説明ファイル'),
  });
  assert.deepEqual(importCharashZip(Buffer.from(archive).toString('base64')).map(sheet => sheet.name), ['一人目', '二人目']);
});

test('キャラッシュJSON・画像ZIPはメイン画像を優先し、保護メモを秘匿欄に残す', () => {
  const raw = {
    format: 'charash-character', formatVersion: 1,
    profile: { name: '画像テスト', memos: [{ title: '保護', body: '試験用の秘匿情報', locked: true }] },
    systems: { emoklore: {} },
    images: [{ file: 'images/extra.png', url: 'https://example.com/extra.png' },
      { file: 'images/main.png', url: 'https://example.com/main.png', main: true }],
  };
  const pack = (folder, raw) => ({
    [folder + '/character.json']: strToU8(JSON.stringify(raw)),
    [folder + '/images/extra.png']: Uint8Array.from([1, 2]), [folder + '/images/main.png']: Uint8Array.from([3, 4]),
  });
  const archive = zipSync({ ...pack('one', raw), ...pack('two', { ...raw, profile: { name: '二人目' } }) });
  const [first, second] = importCharashZip(Buffer.from(archive).toString('base64'));
  assert.equal(first.portrait, 'data:image/png;base64,AwQ=');
  assert.equal(second.name, '二人目');
  assert.equal(fromCharash(raw).portrait, 'https://example.com/main.png');
  assert.match(first.privateMemo, /試験用の秘匿情報/);
  assert.doesNotMatch(JSON.stringify(ccfolia(first, true)), /試験用の秘匿情報/);
});
