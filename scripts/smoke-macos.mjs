import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const temp = await mkdtemp(join(tmpdir(), 'investigator-archive-smoke-'));
const data = join(temp, 'data');
const profile = join(temp, 'profile');
const app = spawn(process.argv[2], [
  '--remote-debugging-port=0',
  `--user-data-dir=${profile}`,
  '--use-mock-keychain',
  '--enable-logging=stderr',
], { env: { ...process.env, TRPG_DATA_DIR: data }, stdio: 'inherit' });

try {
  await once(app, 'spawn');
  const deadline = Date.now() + 60_000;
  let endpoint;
  for (;;) {
    assert.ok(app.exitCode === null && app.signalCode === null, 'Electron exited before it opened the app');
    const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0];
    if (/^\d+$/u.test(port)) {
      endpoint = `http://127.0.0.1:${port}`;
      const ready = await fetch(`${endpoint}/json/version`, { signal: AbortSignal.timeout(1_000) })
        .then(response => response.ok, () => false);
      if (ready) break;
    }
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
    const name = page.getByRole('textbox', { name: '共鳴者名', exact: true });
    await name.fill('macOS 再読込テスト');
    await name.press('Meta+s');
    await page.getByText('保存済み', { exact: false }).waitFor({ timeout: 15_000 });
    await page.reload();
    await name.waitFor({ timeout: 15_000 });
    assert.equal(await name.inputValue(), 'macOS 再読込テスト');

    // Keep Electron's download out of the user's Downloads folder.
    const cdp = await browser.newBrowserCDPSession();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: temp, eventsEnabled: true });
    const downloaded = page.waitForEvent('download', { timeout: 15_000 });
    await page.locator('[data-action="backup"]').click();
    const download = await downloaded;
    assert.equal(await download.failure(), null);
    const file = join(temp, download.suggestedFilename());
    const backup = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(backup.sheets[0].name, 'macOS 再読込テスト');
    await page.locator('[data-action="import"]').first().click();
    await page.locator('#import-file').setInputFiles(file);
    await page.locator('[data-action="preview-import"]').click();
    await page.locator('[data-action="finish-import"]').click({ timeout: 15_000 });
    await page.locator('#library [data-action="select"]').nth(1).waitFor({ timeout: 15_000 });
    const restored = JSON.parse(await readFile(join(data, 'characters.json'), 'utf8'));
    assert.equal(restored.sheets.length, 2);
    assert.ok(restored.sheets.every(item => item.name === 'macOS 再読込テスト'));
    console.log('Packaged app passed save, Command-S, reload, backup and import checks.');
  } finally {
    // Closing the last window can leave Electron running in the Dock.
    // Stop only the isolated test instance if CDP waits for process exit.
    const stop = setTimeout(() => app.kill('SIGKILL'), 5000);
    try {
      await browser.close();
    } finally {
      clearTimeout(stop);
    }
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
    const retry = setTimeout(() => app.kill('SIGKILL'), 5000);
    await exited;
    clearTimeout(retry);
  }
  await rm(temp, { recursive: true, force: true });
}
