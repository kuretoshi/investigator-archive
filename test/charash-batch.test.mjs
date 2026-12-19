import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { strToU8, zipSync } from 'fflate';
import { chromium } from 'playwright-core';
import { createArchive, origin } from '../archive-api.mjs';
import { importCharashZip } from '../archive-import.mjs';
import { downloadCharashCharacters, readCharashPageList, sourceAddress } from '../bridge.mjs';
import { parseImport } from '../public/formats.mjs';
import { toCharash } from '../public/game-formats.mjs';
import { ruleKey } from '../public/game-rules.mjs';
import { normalize } from '../public/model.mjs';

const id = 'TestChar4321';
const view = `https://charash.jp/view/${id}`;
const raw = {
  format: 'charash-character', formatVersion: 1, charash: { sourceToken: id },
  profile: {
    name: '一括取り込みのテスト用キャラクター', visibility: 'private',
    memos: [{ title: '公開メモ', body: '共有用' }, { title: '秘匿メモ', body: '本人用', locked: true }],
    belongings: [{ name: '手帳', quantity: '1', note: '' }],
  },
  systems: {
    emoklore: { abilities: { body: { value: 3 } }, derived: { hp: { value: 13 } } },
    gaiacare: {
      species: '検証用の種別', abilities: { fortune: { value: 5 } }, derived: { hp: { value: 15 } },
      skills: [{ id: 'origin_gc', marker: 'origin', name: 'オリジン', level: 2, value: 7, fused: true }],
    },
    coc6: {
      abilities: { STR: { value: 12 } }, derived: { san: { value: 53, max: 88 }, idea: { value: 65 } },
      skills: [{ name: '目星', category: 'search', value: 50, base: { value: 25 }, occupation: 25 }],
    },
    coc7: { abilities: { STR: { value: 60 } }, derived: { san: { value: 59, max: 99 }, mov: { value: 8 } } },
    '10_st': { explode: { name: '検証用のエクスプロード', ability: '検証用能力' }, demon: { name: '悪魔', layer: 'B10_ck[2]' } },
    none: {},
  },
};
const variants = ['emoklore', 'gaiacare', 'coc6', 'coc7', '10_st'];
const rules = ['emoklore', 'gaiacare', '6', '7', '10_st'];
const zip = Buffer.from(zipSync({ 'テスト/character.json': strToU8(JSON.stringify(raw)) })).toString('base64');

test('キャラッシュ向けにクトゥルフ6版・7版の技能の内訳と装備を出力する', () => {
  for (const edition of [6, 7]) {
    const seven = edition === 7;
    const standard = seven ? '射撃（拳銃）' : '拳銃';
    const sheet = normalize({
      edition, name: '出力テスト', abilities: { STR: seven ? 65 : 13, POW: seven ? 60 : 12 },
      status: { HP: { max: 12, value: 9 }, SAN: { max: 93, value: 55 }, 幸運: { value: 51 } },
      move: 8, build: 1, idea: 65, damageBonus: '+1D4', tags: ['テスト'],
      skills: [{ name: standard, category: '戦闘', base: 20, occupation: 25, interest: 5, growth: 2, value: 56 },
        { name: '検証用の独自技能', category: '知識', value: 40 }],
      possessions: [{ name: 'ペン', count: '1', scope: 'profile' }, { name: '地図' }],
      weapons: [{ name: '検証用の道具', value: standard, damage: '1D4' }],
      background: '出力する背景', memo: '出力するメモ', privateMemo: '出力対象外のメモ',
      portrait: 'data:image/png;base64,abcd', source: { kind: 'charash', url: view + '/coc' + edition, original: raw },
    });
    const file = toCharash(sheet, true);
    assert.deepEqual(Object.keys(file.systems), ['coc' + edition]);
    const game = file.systems['coc' + edition];
    assert.equal(game.skills[0].id, seven ? 'firearms' : 'handgun');
    assert.equal(game.skills[0].specialty, seven ? '拳銃' : '');
    assert.deepEqual(game.skills[0].base, { auto: false, value: 20 });
    assert.equal(game.skills[0].other, 4);
    assert.equal(game.skills[1].id, null);
    assert.equal(game.weapons[0].skill.id, game.skills[0].id);
    assert.deepEqual(game.derived.hp, { base: 12, override: 12, value: 12 });
    assert.deepEqual(game.derived.san, { start: 60, bonus: -5, value: 55, max: 93 });
    assert.deepEqual(game.derived.luck, seven ? { value: 51 } : { base: 51, override: 51, value: 51 });
    assert.equal(seven ? game.derived.mov.value : game.derived.idea.override, seven ? 8 : 65);
    assert.equal(file.charash, undefined);
    assert.equal(file.images, undefined);
    assert.doesNotMatch(JSON.stringify(file), /出力対象外のメモ|sourceToken/);
    const [reloaded] = parseImport(JSON.stringify(file));
    assert.equal(reloaded.edition, edition);
    assert.equal(reloaded.abilities.STR, seven ? 65 : 13);
    assert.equal(reloaded.skills[0].name, standard);
    assert.equal(reloaded.skills[0].value, 56);
    assert.equal(reloaded.status.SAN.value, 55);
    assert.deepEqual(reloaded.possessions.map(row => [row.name, row.scope]), [['ペン', 'profile'], ['地図', '']]);
    assert.equal(reloaded.background, sheet.background);
    assert.match(reloaded.memo, /出力するメモ/);

    const updating = toCharash(sheet, true, true);
    assert.deepEqual(updating.charash, { sourceToken: id });
    assert.equal(updating.systems['coc' + edition].systemMemos, undefined);
    const withoutMemo = toCharash(sheet);
    assert.equal(withoutMemo.profile.background, undefined);
    assert.equal(withoutMemo.systems['coc' + edition].systemMemos, undefined);
  }
});

test('キャラッシュのJSON・ZIPから同じキャラクターの5種類のシートを保存形式に変換する', () => {
  const records = parseImport(JSON.stringify(raw));
  assert.deepEqual(importCharashZip(zip), records);
  assert.deepEqual(records.map(ruleKey), rules);
  assert.deepEqual(records.map(record => record.source.url), variants.map(system => `${view}/${system}`));
  for (const [index, record] of records.entries()) {
    assert.deepEqual(Object.keys(record.source.original.systems), [variants[index]]);
    assert.match(record.memo, /共有用/);
    assert.doesNotMatch(record.memo, /本人用/);
    assert.match(record.privateMemo, /本人用/);
    assert.equal(sourceAddress(record.source.url).system, variants[index]);
  }
  const [emo, gaia, sixth, seventh, lost] = records;
  assert.equal(emo.status.HP.value, 13);
  assert.equal(gaia.status.オリジン.value, 2);
  assert.equal(gaia.abilities.fortune, 5);
  assert.equal(gaia.gaiacare.talents[0].fused, '1');
  assert.equal(gaia.gaiacare.items[0].name, '手帳');
  assert.deepEqual([sixth.abilities.STR, seventh.abilities.STR], [12, 60]);
  assert.deepEqual(sixth.status.SAN, { value: 53, max: 88 });
  assert.equal(sixth.skills[0].category, '探索');
  assert.equal(seventh.move, 8);
  assert.equal(lost['10_st'].explodeAbility, '検証用能力');
  assert.equal(lost['10_st'].demonLayer, 'B10_ck[2]');
});

test('キャラッシュの一覧から同一オリジンのキャラクターIDを重複なく取得する', () => {
  const location = new URL('https://charash.jp/');
  const document = { querySelectorAll: selector => selector === '.cs-hlabel b'
    ? [{ textContent: '2人' }]
    : [{ href: view + '/emoklore' }, { href: 'https://charash.jp/edit/' + id },
      { href: 'https://charash.jp/edit/TestChar2222' }, { href: 'https://example.org/edit/Foreign123' }] };
  const read = () => runInNewContext(`JSON.stringify((${readCharashPageList})())`, { location, document, URL });
  assert.deepEqual(JSON.parse(read()), { total: 2, ids: [id, 'TestChar2222'] });
  location.pathname = '/login';
  assert.equal(JSON.parse(read()), null);
});

test('クトゥルフの直接出力はキャラッシュの確認画面まで渡し、登録用の操作を提供しない', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'trpg-archive-charash-direct-'));
  const archive = createArchive(dir);
  t.after(async () => {
    await archive.close();
    await rm(dir, { recursive: true, force: true });
  });
  let address = 'about:blank';
  const files = [];
  const page = {
    url: () => address,
    isClosed: () => false,
    goto: async next => { address = next; },
    bringToFront: async () => {},
    click: async selector => assert.equal(selector, '.cs-gear button[aria-label="設定メニュー"]'),
    waitForFunction: async () => ({ jsonValue: async () => ({ ready: 1, total: files.at(-1).length, failed: files.at(-1).length - 1 }) }),
    evaluate: async (_, file) => {
      assert.equal(address, 'https://charash.jp/');
      if (file) {
        assert.equal(file.selector, '[role="dialog"][aria-label="インポート"]');
        files.push(file.entries.flatMap(entry => entry.base64 ? importCharashZip(entry.base64) : [JSON.parse(entry.text)]));
      }
      return true;
    },
  };
  const browser = Object.assign(new EventEmitter(), {
    pages: () => [page], close: async () => { browser.emit('close'); },
  });
  t.mock.method(chromium, 'launchPersistentContext', async () => browser);
  const post = (path, body, app = archive) => app.handle(Object.assign(new Request(origin + '/api/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TRPG-App': 'local' }, body: JSON.stringify(body),
  }), { initiatorOrigin: origin }));
  const ids = [];
  for (const edition of [6, 7]) {
    const sheet = { name: '直接出力の検証用', edition, abilities: { STR: 60 }, memo: '公開用メモ', privateMemo: '秘匿用メモ',
      source: { kind: 'charash', url: view + '/coc' + edition } };
    const reply = await post('export/charash/open', { sheet, includeMemo: true, updateCharash: edition === 7 });
    assert.deepEqual(await reply.json(), { preview: true, ready: 1, total: 1, failed: 0 });
    const [file] = files.at(-1);
    assert.deepEqual(Object.keys(file.systems), ['coc' + edition]);
    assert.equal(file.systems['coc' + edition].abilities.STR.base, 60);
    assert.doesNotMatch(JSON.stringify(file), /秘匿用メモ/);
    assert.equal(file.charash?.sourceToken, edition === 7 ? id : undefined);
    assert.equal((await post('export/charash/apply', { sheet })).status, 404);
    ids.push((await (await post('sheets', sheet)).json()).id);
  }
  assert.equal((await post('export/charash/open', { ids: ['missing'] })).status, 404);
  assert.equal((await post('export/charash/open', { ids: Array(201).fill(ids[0]) })).status, 400);
  const batch = await post('export/charash/open', { ids });
  assert.deepEqual(await batch.json(), { preview: true, ready: 1, total: 2, failed: 1 });
  assert.equal(files.length, 3);
  assert.deepEqual(files.at(-1).map(file => Object.keys(file.systems)), [['coc6'], ['coc7']]);
  assert.ok(files.at(-1).every(file => file.charash === undefined));
  const opened = [];
  const manual = createArchive(dir, { getDefaultBrowser: async () => ({}), openExternal: async url => { opened.push(url); } });
  const fallback = await (await post('export/charash/open', { ids }, manual)).json();
  assert.equal(fallback.manual, true);
  assert.deepEqual(opened, ['https://charash.jp/']);
  assert.deepEqual(importCharashZip(fallback.zip).map(ruleKey), ['6', '7']);
  const portrait = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9Z0AAAAASUVORK5CYII=';
  const sheet = { name: '立ち絵つき', edition: 7, portrait, source: { kind: 'charash', url: view + '/coc7' } };
  const direct = await post('export/charash/open', { sheet, includePortrait: true });
  assert.equal(direct.status, 200);
  assert.equal(files.at(-1)[0].portrait, portrait);
  const file = async body => (await post('export/charash/file', { sheet, includePortrait: true, ...body })).json();
  assert.equal(importCharashZip((await file({})).base64)[0].portrait, portrait);
  const updating = await file({ updateCharash: true });
  assert.equal(JSON.parse(updating.text).images, undefined);
  assert.equal(importCharashZip((await file({ updateCharash: true, replacePortrait: true })).base64)[0].portrait, portrait);
  const local = await post('export/charash/file', { sheet: { ...sheet, portrait: 'http://127.0.0.1/portrait.png' }, includePortrait: true });
  assert.equal(local.status, 422);
  assert.match((await local.json()).error, /公開画像のURL/);
  await manual.close();
});

test('キャラッシュ一括取り込みは一覧を確認し、選択後に別の版を残してローカルに追加する', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'trpg-archive-charash-test-'));
  const archive = createArchive(dir);
  t.after(async () => {
    await archive.close();
    await rm(dir, { recursive: true, force: true });
  });
  let address = 'about:blank';
  let list = null;
  let downloads = 0;
  const page = {
    url: () => address,
    isClosed: () => false,
    goto: async next => { address = next; },
    waitForFunction: async () => {},
    bringToFront: async () => {},
    evaluate: async (operation, args) => {
      assert.equal(address, 'https://charash.jp/');
      if (operation === readCharashPageList) return list;
      assert.equal(operation, downloadCharashCharacters);
      assert.deepEqual(args, { ids: [id], systems: variants });
      downloads++;
      return { status: 200, base64: zip };
    },
  };
  const browser = Object.assign(new EventEmitter(), {
    pages: () => [page], close: async () => { browser.emit('close'); },
  });
  t.mock.method(chromium, 'launchPersistentContext', async () => {
    address = 'about:blank';
    return browser;
  });
  const call = (path, body) => archive.handle(Object.assign(new Request(origin + '/api/' + path, {
    method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-TRPG-App': 'local' },
    body: body && JSON.stringify(body),
  }), { initiatorOrigin: origin }));
  const library = async () => (await (await call('library')).json()).sheets;
  await call('sheets', { name: '編集済みの6版', edition: 6, source: { kind: 'charash', url: view + '/coc6' } });
  assert.equal((await call('import/charash/open', {})).status, 200);
  assert.equal((await call('import/charash/preview', {})).status, 422);
  list = { total: 2, ids: [id] };
  assert.equal((await call('import/charash/preview', {})).status, 422);
  assert.equal(downloads, 0);

  list = { total: 1, ids: [id] };
  const { characters, sheets, skipped, failed } = await (await call('import/charash/preview', {})).json();
  assert.equal(characters, 1);
  assert.deepEqual(sheets.map(ruleKey), ['emoklore', 'gaiacare', '7', '10_st']);
  assert.equal(skipped, 1);
  assert.equal(failed, 0);
  assert.equal((await library()).length, 1);
  assert.equal((await call('import/charash/save', {})).status, 201);
  const saved = await library();
  assert.equal(saved.length, 5);
  assert.equal(saved[0].name, '編集済みの6版');
  assert.equal((await call('import/charash/save', {})).status, 400);
  assert.deepEqual(await (await call('import/charash/preview', {})).json(), { sheets: [], skipped: 5, failed: 0, characters: 1 });
});
