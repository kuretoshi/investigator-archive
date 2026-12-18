import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { importCharashZip } from '../archive-import.mjs';
import { sourceAddress } from '../bridge.mjs';
import { parseImport } from '../public/formats.mjs';
import { fromCharash, fromShinobi, toCharash, toShinobi } from '../public/game-formats.mjs';
import { emoTarget, shinobiTarget } from '../public/game-rules.mjs';
import { blank, ccfolia, normalize } from '../public/model.mjs';

const sampleCharash = {
  format: 'charash-character', formatVersion: 1, charash: { sourceToken: 'authorSheet123' },
  profile: { name: '検証用共鳴者', background: '公開可能な設定', items: [{ name: '手帳', quantity: '1' }] },
  systems: { emoklore: {
    abilities: { body: { base: 5 }, dexterity: { base: 2 }, mind: { base: 3 }, intellect: { base: 5 } },
    derived: { hp: { base: 15, override: 18, value: 18 } },
    skills: [{ id: 'search', name: '検索', level: 2, ability: 'intellect', marker: 'normal', value: 7 },
      { id: 'speed', name: 'スピード', level: 2, ability: 'body', marker: 'normal' }],
    weapons: [{ name: '道具', quantity: '1', skill: { id: 'search', name: '検索' } }],
    resonance: { level: { acquired: 1, permanent: 2 }, emotions: { surface: '喜び', hidden: '非公開の感情' } },
    items: [{ name: '共鳴者の道具', quantity: '1' }],
  } },
};

test('エモクロアの版、技能、共鳴、HP、所持品をキャラッシュ形式へ往復する', () => {
  const sheet = fromCharash(sampleCharash);
  assert.equal(sheet.edition, null);
  assert.equal(sheet.status.共鳴.value, 3);
  assert.equal(sheet.status.MP.max, 8);
  assert.equal(emoTarget(sheet.skills[0], sheet.abilities), 7);
  assert.equal(sheet.weapons[0].value, '検索');
  const saved = toCharash(sheet, true, true);
  assert.equal(saved.charash.sourceToken, 'authorSheet123');
  assert.deepEqual(saved.systems.emoklore.derived.hp, { base: 15, override: 18, value: 18 });
  assert.deepEqual(saved.profile.items.map(item => item.name), ['手帳']);
  assert.deepEqual(saved.systems.emoklore.items.map(item => item.name), ['共鳴者の道具']);
  assert.equal(saved.systems.emoklore.weapons[0].skill.id, 'search');
  assert.equal(parseImport(JSON.stringify(saved))[0].system, 'emoklore');
  assert.equal(toCharash(sheet).charash, undefined);
});

test('エモクロアの判定値とココフォリア駒を生成し、駒から再取り込みする', () => {
  const sheet = fromCharash(sampleCharash);
  const output = ccfolia(normalize({ ...sheet, privateMemo: '秘匿メモ' }), true);
  assert.equal(output.data.initiative, 7);
  assert.match(output.data.commands, /2DM<=7 検索/);
  assert.match(output.data.commands, /\{共鳴\}DM<=\{強度\}/);
  assert.doesNotMatch(output.data.memo, /秘匿メモ|非公開の感情/);
  assert.equal(emoTarget({ id: 'resuscitation', ability: 'intellect', target: null, level: 3 }, sheet.abilities), 3);
  const restored = parseImport(JSON.stringify(output))[0];
  assert.equal(restored.system, 'emoklore');
  assert.equal(restored.status.共鳴.value, 3);
  assert.equal(restored.skills[0].level, 2);
});

test('キャラッシュZIPを展開し、主画像をローカルの立ち絵として保持する', () => {
  const raw = { ...sampleCharash, images: [{ file: 'images/1.png' }] };
  const zip = zipSync({ 'demo/character.json': strToU8(JSON.stringify(raw)), 'demo/images/1.png': new Uint8Array([137, 80, 78, 71]) });
  const [sheet] = importCharashZip(Buffer.from(zip).toString('base64'));
  assert.equal(sheet.system, 'emoklore');
  assert.match(sheet.portrait, /^data:image\/png;base64,/);
  assert.equal(sheet.name, raw.profile.name);
});

test('シノビガミの代用値はギャップ、使用不可、接続を反映する', () => {
  const data = blank('shinobigami').shinobigami;
  data.learned.push({ id: '0:0' });
  assert.equal(shinobiTarget(data, 0, 0), 5);
  assert.equal(shinobiTarget(data, 0, 1), 7);
  data.gaps = [0];
  assert.equal(shinobiTarget(data, 0, 1), 6);
  data.wrapColumns = true;
  data.wrapGap = true;
  data.wrapRows = true;
  assert.equal(shinobiTarget(data, 10, 5), 7);
  data.damaged = [0];
  assert.equal(shinobiTarget(data, 0, 0), null);
});

test('倉庫形式に特技・忍法を書き戻し、秘密を含める選択を尊重する', () => {
  const sheet = blank('shinobigami');
  sheet.name = '検証用忍者';
  sheet.privateMemo = '使命とは別の秘密';
  sheet.shinobigami.clan = '比良坂機関';
  sheet.shinobigami.learned = [{ id: '0:0' }, { id: '0:5', hidden: true }];
  sheet.shinobigami.damaged = [2];
  sheet.shinobigami.ninpo = [{ name: '公開忍法' }, { name: '秘匿忍法', hidden: '1' }];
  sheet.shinobigami.ougi = [{ name: '秘密の奥義' }];
  const normalized = normalize(sheet);
  const publicData = toShinobi(normalized);
  assert.equal(publicData.base.upperstyle, 'cd');
  assert.equal(publicData.skills.damage.check2, '0');
  assert.equal(publicData.ninpou.length, 1);
  assert.equal(publicData.learned.length, 1);
  assert.equal(publicData.secret, undefined);
  const restored = fromShinobi(toShinobi(normalized, false, true));
  assert.deepEqual(restored.shinobigami.damaged, [2]);
  assert.equal(restored.shinobigami.learned[1].hidden, true);
  assert.equal(restored.shinobigami.ougi[0].name, '秘密の奥義');
  assert.equal(restored.privateMemo, sheet.privateMemo);
  const piece = ccfolia(normalized, true);
  assert.match(piece.data.commands, /SG>=5 《絡繰術》/);
  assert.match(piece.data.commands, /SG>=15 《異形化》/);
  assert.doesNotMatch(JSON.stringify(piece), /使命とは別の秘密|秘密の奥義|秘匿忍法/);
  assert.equal(parseImport(JSON.stringify(piece))[0].system, 'shinobigami');
});

test('新しいサービスの正規URLを組み立て、旧データのクトゥルフ版を維持する', () => {
  assert.equal(sourceAddress('https://charash.jp/view/authorSheet123/emoklore').api, 'https://charash.jp/api/v1/characters/authorSheet123');
  assert.equal(sourceAddress('https://pbx.character-sheets.appspot.com/shinobigami/edit.html?key=abcdefghijklmnopqrstu').kind, 'shinobi');
  assert.equal(normalize({ name: '旧シート', edition: 7 }).system, 'coc');
  assert.equal(normalize({ name: '旧シート', edition: 7 }).edition, 7);
});
