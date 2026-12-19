import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright-core';
import puppeteer from 'puppeteer-core';
import { createArchive, origin } from '../archive-api.mjs';
import { convertIacharaList } from '../bridge.mjs';
import { identifyBrowser, selectImportBrowser } from '../link-browser.mjs';
import { defaultPaletteTemplate } from '../public/model.mjs';

test('デスクトップ版は既存ライブラリーを開き、アプリからの保存だけを受け付ける', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'trpg-archive-test-'));
  const initial = {
    id: '00000000-0000-4000-a000-000000000001', name: '以前の探索者', edition: 7, revision: 1,
    createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
  };
  await writeFile(join(dir, 'characters.json'), JSON.stringify({ format: 'investigator-archive', version: 1, sheets: [initial] }));
  const archive = createArchive(dir);
  const call = (path, { initiator = origin, method = 'GET', body } = {}) => archive.handle(Object.assign(new Request(origin + path, {
    method, headers: { 'Content-Type': 'application/json', 'X-TRPG-App': 'local' }, body: body && JSON.stringify(body),
  }), { initiatorOrigin: initiator }));
  try {
    const library = await call('/api/library');
    assert.equal(library.status, 200);
    assert.deepEqual((await library.json()).sheets, [initial]);
    const foreign = await call('/api/sheets', { initiator: 'https://example.org', method: 'POST', body: { name: '外部ページ' } });
    assert.equal(foreign.status, 403);
    const update = await call('/api/sheets/' + initial.id, { method: 'PUT', body: { ...initial, name: '編集済み' } });
    assert.equal(update.status, 200);
    const record = await update.json();
    assert.equal(record.revision, 2);
    assert.equal(record.edition, 7);
    const conflict = await call('/api/sheets/' + initial.id, { method: 'PUT', body: initial });
    assert.equal(conflict.status, 409);
    const apply = await call('/api/export/iachara/apply', { method: 'POST', body: { sheet: record } });
    assert.equal(apply.status, 422);
    assert.match((await apply.json()).error, /連携ブラウザーを開く/);
    assert.deepEqual((await (await call('/api/library')).json()).sheets, [record]);
  } finally {
    await archive.close();
    for (const name of ['characters.json', 'characters.previous.json', 'characters.tmp']) {
      await unlink(join(dir, name)).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }
    await rmdir(dir);
  }
});

test('いあきゃらのキャラ一覧から6版・7版を変換し、重複と不正な行を除く', () => {
  const sixth = { id: 123, name: '六版', data: { version: '6th', profile: {}, abilities: { str: { value: 13 } } } };
  const seventh = { id: '456', data: { version: '7th', profile: { name: '七版' }, abilities: { str: { value: 60 } } } };
  const { sheets, failed } = convertIacharaList([sixth, seventh, sixth, { id: 789, data: {} }, null]);
  assert.equal(failed, 2);
  assert.deepEqual(sheets.map(sheet => [sheet.name, sheet.edition, sheet.abilities.STR, sheet.source.url]), [
    ['六版', 6, 13, 'https://iachara.com/view/123'],
    ['七版', 7, 60, 'https://iachara.com/view/456'],
  ]);
  assert.deepEqual(convertIacharaList([]), { sheets: [], failed: 0 });
  assert.throws(() => convertIacharaList({ error: 'unauthenticated' }), /ログイン状態/);
});

test('チャットパレット設定をゲームシステム別に保存し、初期値へ戻せる', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'trpg-archive-palettes-'));
  const archive = createArchive(dir);
  t.after(async () => { await archive.close(); await rm(dir, { recursive: true, force: true }); });
  const call = (app, rule = '', body) => app.handle(Object.assign(new Request(origin + '/api/settings/palettes' + rule, {
    method: body ? 'PUT' : 'GET', headers: { 'Content-Type': 'application/json', 'X-TRPG-App': 'local' }, body: body && JSON.stringify(body),
  }), { initiatorOrigin: origin }));
  const six = { layout: '6版\n{{技能判定}}', line: '{{判定式}} {{項目名}}' };
  const seven = { layout: '7版\n{{能力値判定}}', line: '{{判定式}} 《{{項目名}}》' };
  for (const response of await Promise.all([call(archive, '/6', six), call(archive, '/7', seven)])) assert.equal(response.status, 200);
  const reopened = createArchive(dir);
  t.after(() => reopened.close());
  assert.deepEqual(await (await call(reopened)).json(), { 6: six, 7: seven });
  const reset = await call(reopened, '/6', defaultPaletteTemplate('6'));
  assert.deepEqual(await reset.json(), { 7: seven });
});

test('いあきゃら一括取り込みは確認後に新規シートだけを保存する', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'trpg-archive-iachara-test-'));
  const archive = createArchive(dir);
  t.after(async () => {
    await archive.close();
    await rm(dir, { recursive: true, force: true });
  });
  const list = [
    { id: 123, data: { version: '6th', profile: { name: 'いあきゃら側の名前' }, abilities: {} } },
    { id: 456, data: { version: '7th', profile: { name: '新規の探索者' }, abilities: {} } },
  ];
  let address = 'about:blank';
  let accountId = 'GUEST';
  let listReads = 0;
  let closes = 0;
  let importPageClosed = false;
  let otherPage;
  const page = {
    url: () => address,
    isClosed: () => importPageClosed,
    close: async () => { importPageClosed = true; },
    goto: async url => { address = url; },
    bringToFront: async () => {},
    reload: async () => {},
    waitForResponse: async filter => [
      {
        url: () => 'https://apiv3.iachara.com/v3/user/information',
        request: () => ({ method: () => 'GET' }),
        ok: () => false,
        status: () => 304,
        json: async () => ({ id: accountId }),
      },
      {
        url: () => 'https://apiv3.iachara.com/v3/user/charasheet',
        request: () => ({ method: () => 'GET' }),
        ok: () => false,
        status: () => 304,
        json: async () => { listReads++; return list; },
      },
    ].find(filter),
  };
  const browser = Object.assign(new EventEmitter(), {
    pages: () => otherPage ? [page, otherPage] : [page],
    close: async () => { closes++; browser.emit('close'); },
  });
  t.mock.method(chromium, 'launchPersistentContext', async () => {
    address = 'about:blank';
    importPageClosed = false;
    return browser;
  });
  const call = (path, body) => archive.handle(Object.assign(new Request(origin + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-TRPG-App': 'local' },
    body: body && JSON.stringify(body),
  }), { initiatorOrigin: origin }));
  const saved = await call('sheets', { name: 'ローカルで編集済み', source: { kind: 'iachara', url: 'https://iachara.com/char/123/view' } });
  assert.equal(saved.status, 201);
  assert.equal((await call('import/iachara/open', {})).status, 200);
  assert.equal((await call('import/iachara/preview', {})).status, 422);
  assert.equal(listReads, 0);
  assert.equal(closes, 1);
  accountId = 'test-account';
  const preview = await call('import/iachara/preview', {});
  assert.deepEqual(await preview.json(), { sheets: [{ name: '新規の探索者', edition: 7, skills: 0 }], skipped: 1, failed: 0 });
  assert.equal((await (await call('library')).json()).sheets.length, 1);
  assert.equal(closes, 1);
  const result = await call('import/iachara/save', {});
  assert.equal(result.status, 201);
  assert.equal(closes, 2);
  assert.equal((await result.json())[0].name, '新規の探索者');
  assert.equal((await call('import/iachara/save', {})).status, 400);
  const { sheets } = await (await call('library')).json();
  assert.deepEqual(sheets.map(sheet => sheet.name), ['ローカルで編集済み', '新規の探索者']);
  otherPage = { url: () => 'https://example.org/', isClosed: () => false };
  assert.deepEqual(await (await call('import/iachara/preview', {})).json(), { sheets: [], skipped: 2, failed: 0 });
  assert.equal(importPageClosed, true);
  assert.equal(closes, 2);
});

test('ログイン用ブラウザーは許可した選択肢から解決する', async () => {
  const path = process.platform === 'win32' ? 'D:\\Browsers\\Chrome\\chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const preferred = { id: 'chrome', name: 'Chrome', path };
  assert.deepEqual(await selectImportBrowser('auto', preferred), { id: 'chrome', name: 'Google Chrome', path });
  assert.deepEqual(await selectImportBrowser('chrome', preferred), { id: 'chrome', name: 'Google Chrome', path });
  assert.equal(await selectImportBrowser('default', preferred), preferred);
  await assert.rejects(selectImportBrowser(path, preferred), /一覧から/);
});

test('ログインを検知すると同じブラウザーで一覧を読み、ライブラリーへの追加後に閉じる', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'trpg-archive-watch-'));
  const archive = createArchive(dir);
  t.after(async () => { await archive.close(); await rm(dir, { recursive: true, force: true }); });
  const opened = Promise.withResolvers();
  const signedIn = Promise.withResolvers();
  const url = 'https://iachara.com/mypage';
  const reply = (path, body) => ({
    url: () => 'https://apiv3.iachara.com' + path, request: () => ({ method: () => 'GET' }),
    ok: () => true, json: async () => body,
  });
  const guest = reply('/v3/user/information', { id: 'GUEST' });
  const account = reply('/v3/user/information', { id: 'test-account' });
  const list = reply('/v3/user/charasheet', [
    { id: 123, data: { version: '7th', profile: { name: 'テストシート' }, abilities: {} } },
  ]);
  let waitingForLogin = true;
  let closed = 0;
  const page = {
    url: () => url, isClosed: () => false,
    goto: async target => { assert.equal(target, url); opened.resolve(); },
    reload: async () => {},
    waitForResponse: async filter => {
      if (waitingForLogin) {
        waitingForLogin = false;
        assert.equal(await filter(guest), false);
        await signedIn.promise;
        assert.equal(await filter(account), true);
        return account;
      }
      return [account, list].find(filter);
    },
  };
  const browser = Object.assign(new EventEmitter(), { pages: () => [page], close: async () => { closed++; } });
  const launch = t.mock.method(chromium, 'launchPersistentContext', async () => browser);
  const post = (path, body) => archive.handle(Object.assign(new Request(origin + '/api/import/iachara/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TRPG-App': 'local' }, body: JSON.stringify(body),
  }), { initiatorOrigin: origin }));
  const watching = post('watch', { browser: 'default' });
  await opened.promise;
  assert.equal(closed, 0);
  signedIn.resolve();
  const preview = await (await watching).json();
  assert.deepEqual(preview.sheets, [{ name: 'テストシート', edition: 7, skills: 0 }]);
  assert.equal(launch.mock.callCount(), 1);
  assert.equal(closed, 0);
  assert.equal((await post('save', {})).status, 201);
  assert.equal(closed, 1);
  const pending = Promise.withResolvers();
  const blocked = Promise.withResolvers();
  t.mock.method(page, 'waitForResponse', () => { blocked.resolve(); return pending.promise; });
  const second = post('watch', { browser: 'default' });
  await blocked.promise;
  await post('cancel', {});
  assert.deepEqual(await (await second).json(), { cancelled: true });
  assert.equal(closed, 2);
});

test('既定ブラウザーでサイトを開き、自動連携に未対応なら手動操作を案内する', async () => {
  const opened = [];
  const archive = createArchive(join(tmpdir(), 'unused-default-browser-test'), {
    getDefaultBrowser: async () => ({ name: 'Unrecognized Browser' }),
    openExternal: async url => { opened.push(url); },
  });
  const call = (path, body = {}) => archive.handle(Object.assign(new Request(origin + '/api/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TRPG-App': 'local' }, body: JSON.stringify(body),
  }), { initiatorOrigin: origin }));
  assert.deepEqual(await (await call('import/iachara/open')).json(), { manual: true });
  assert.deepEqual(opened, ['https://iachara.com/mypage']);
  assert.equal((await call('import/iachara/preview')).status, 422);
  assert.deepEqual(await (await call('export/charash/open', { sheet: { name: '探索者', edition: 7 } })).json(), { manual: true });
  assert.equal(opened.at(-1), 'https://charash.jp/');
  const path = process.platform === 'win32' ? 'C:\\Program Files\\Mozilla Firefox\\firefox.exe' : '/Applications/Firefox.app';
  assert.equal(identifyBrowser({ name: 'Firefox', path }).id, 'firefox');
  await archive.close();
});

test('いあきゃらの公開URLは既定のFloorpか、対応する別のブラウザーで読み込む', async t => {
  const url = 'https://iachara.com/view/123';
  const reply = {
    url: () => 'https://apiv3.iachara.com/v3/charasheet/123',
    request: () => ({ method: () => 'GET' }),
    ok: () => true,
    json: async () => ({ data: { data: { version: '7th', profile: { name: '公開シート' }, abilities: {} } } }),
  };
  let closes = 0;
  const browser = {
    newPage: async () => ({
      goto: async address => assert.equal(address, url),
      waitForResponse: async filter => {
        assert.ok(filter(reply));
        return reply;
      },
    }),
    close: async () => { closes++; },
  };
  const floorp = t.mock.method(puppeteer, 'launch', async () => browser);
  const chromiumFallback = t.mock.method(chromium, 'launch', async () => browser);
  const path = process.platform === 'win32' ? 'C:\\Program Files\\Ablaze Floorp\\floorp.exe' : '/Applications/Floorp.app';
  let preferred = { name: 'Floorp', path };
  const archive = createArchive(join(tmpdir(), 'unused-public-import-test'), { getDefaultBrowser: async () => preferred });
  t.after(() => archive.close());
  async function readPublicSheet() {
    const response = await archive.handle(Object.assign(new Request(origin + '/api/import', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TRPG-App': 'local' }, body: JSON.stringify({ url }),
    }), { initiatorOrigin: origin }));
    assert.equal(response.status, 200);
    assert.equal((await response.json())[0].name, '公開シート');
  }
  await readPublicSheet();
  assert.equal(floorp.mock.callCount(), 1);
  const [options] = floorp.mock.calls[0].arguments;
  assert.equal(options.browser, 'firefox');
  assert.equal(options.executablePath, process.platform === 'win32' ? path : path + '/Contents/MacOS/floorp');
  assert.equal(options.headless, true);
  assert.equal(chromiumFallback.mock.callCount(), 0);

  preferred = { name: 'Unrecognized Browser' };
  await readPublicSheet();
  assert.equal(chromiumFallback.mock.callCount(), 1);
  assert.equal(closes, 2);
});
