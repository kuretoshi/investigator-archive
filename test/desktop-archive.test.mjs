import assert from 'node:assert/strict';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createArchive, origin } from '../archive-api.mjs';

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
    assert.deepEqual((await (await call('/api/library')).json()).sheets, [record]);
  } finally {
    await archive.close();
    for (const name of ['characters.json', 'characters.previous.json', 'characters.tmp']) {
      await unlink(join(dir, name)).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }
    await rmdir(dir);
  }
});
