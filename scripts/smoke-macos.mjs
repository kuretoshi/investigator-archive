import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const server = createServer().listen(0, '127.0.0.1');
await once(server, 'listening');
const { port } = server.address();
await new Promise(resolve => server.close(resolve));

const temp = await mkdtemp(join(tmpdir(), 'investigator-archive-smoke-'));
const data = join(temp, 'data');
const endpoint = `http://127.0.0.1:${port}`;
const app = spawn(process.argv[2], [
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${join(temp, 'profile')}`,
  '--use-mock-keychain',
  '--enable-logging=stderr',
], { env: { ...process.env, TRPG_DATA_DIR: data }, stdio: 'inherit' });

try {
  await once(app, 'spawn');
  const deadline = Date.now() + 30_000;
  for (;;) {
    assert.equal(app.exitCode, null, 'Electron exited before it opened the app');
    const ready = await fetch(`${endpoint}/json/version`, { signal: AbortSignal.timeout(1_000) })
      .then(response => response.ok, () => false);
    if (ready) break;
    assert.ok(Date.now() < deadline, 'Electron did not open its local debugging port');
    await delay(200);
  }

  const browser = await chromium.connectOverCDP(endpoint, { timeout: 15_000 });
  try {
    const [context] = browser.contexts();
    const page = context.pages()[0] ?? await context.waitForEvent('page', { timeout: 15_000 });
    await page.waitForURL('trpg-archive://archive/', { timeout: 15_000 });
    await page.getByRole('heading', { name: '探索者をこのPCに保管' }).waitFor({ timeout: 15_000 });
    await page.locator('[data-action="new"]').first().click({ timeout: 15_000 });
    await page.locator('#new-edition').selectOption('emoklore');
    await page.getByRole('button', { name: 'シートを作成', exact: true }).click();
    await page.getByRole('textbox', { name: '共鳴者名', exact: true }).fill('macOS 保存テスト');
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await page.getByText('保存済み', { exact: false }).waitFor({ timeout: 15_000 });

    const { sheets } = JSON.parse(await readFile(join(data, 'characters.json'), 'utf8'));
    assert.equal(sheets[0].name, 'macOS 保存テスト');
    assert.equal(sheets[0].system, 'emoklore');
    console.log('Packaged app launched and saved an Emoklore character.');
  } finally {
    const session = await browser.newBrowserCDPSession();
    await session.send('Browser.close').catch(() => {});
    await browser.close();
  }
} catch (error) {
  if (app.pid && app.exitCode === null) {
    const sample = join(temp, 'sample.txt');
    spawnSync('/usr/bin/sample', [String(app.pid), '1', '10', '-file', sample], { timeout: 10_000 });
    const details = await readFile(sample, 'utf8').catch(() => '');
    if (details) console.error(details.split('\n').slice(0, 110).join('\n'));
  }
  throw error;
} finally {
  if (app.pid && app.exitCode === null && app.signalCode === null) {
    const exited = once(app, 'exit');
    app.kill();
    await exited;
  }
  await rm(temp, { recursive: true, force: true });
}
