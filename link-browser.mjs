import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { chromium } from 'playwright-core';

const linkBrowsers = {
  chrome: 'Google Chrome',
  msedge: 'Microsoft Edge',
  firefox: 'Firefox',
  floorp: 'Floorp',
  brave: 'Brave',
  vivaldi: 'Vivaldi',
  chromium: 'Chromium',
};

const geckoBrowsers = new Set(['firefox', 'floorp']);
const automaticBrowsers = process.platform === 'win32'
  ? ['msedge', 'chrome', 'firefox', 'floorp']
  : ['chrome', 'msedge', 'firefox', 'floorp'];

const macExecutables = {
  'google chrome': ['chrome', 'Google Chrome'],
  'microsoft edge': ['msedge', 'Microsoft Edge'],
  firefox: ['firefox', 'firefox'],
  floorp: ['floorp', 'floorp'],
  'brave browser': ['brave', 'Brave Browser'],
  vivaldi: ['vivaldi', 'Vivaldi'],
  chromium: ['chromium', 'Chromium'],
};

const windowsBrowsers = {
  'chrome.exe': 'chrome', 'msedge.exe': 'msedge', 'firefox.exe': 'firefox',
  'floorp.exe': 'floorp', 'brave.exe': 'brave', 'vivaldi.exe': 'vivaldi',
};

export function identifyBrowser({ name, path } = {}) {
  if (!path) return { name };
  if (process.platform === 'darwin') {
    const bundle = path.match(/^.*?\.app(?=\/|$)/i)?.[0];
    const key = bundle && basename(bundle, '.app').toLowerCase();
    const recognized = Object.hasOwn(macExecutables, key) && macExecutables[key];
    if (!recognized) return { name };
    const [id, binary] = recognized;
    return { id, name, path: join(bundle, 'Contents', 'MacOS', binary) };
  }
  const executable = basename(path).toLowerCase();
  const id = executable === 'chrome.exe' && /chromium/i.test(path)
    ? 'chromium'
    : Object.hasOwn(windowsBrowsers, executable) && windowsBrowsers[executable];
  return { id, name, path };
}

const locations = {
  chrome: ['Google Chrome', 'Google Chrome', 'Google/Chrome/Application/chrome.exe'],
  msedge: ['Microsoft Edge', 'Microsoft Edge', 'Microsoft/Edge/Application/msedge.exe'],
  firefox: ['Firefox', 'firefox', 'Mozilla Firefox/firefox.exe'],
  floorp: ['Floorp', 'floorp', 'Ablaze Floorp/floorp.exe'],
  brave: ['Brave Browser', 'Brave Browser', 'BraveSoftware/Brave-Browser/Application/brave.exe'],
  vivaldi: ['Vivaldi', 'Vivaldi', 'Vivaldi/Application/vivaldi.exe'],
  chromium: ['Chromium', 'Chromium', 'Chromium/Application/chrome.exe'],
};

async function findExecutable(browser, required = true) {
  const [bundle, executable, windowsPath] = locations[browser];
  const paths = process.platform === 'darwin'
    ? ['/Applications', join(homedir(), 'Applications')].map(root => join(root, bundle + '.app', 'Contents', 'MacOS', executable))
    : [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
      .filter(Boolean).map(root => join(root, windowsPath));
  for (const path of paths) {
    try {
      await access(path);
      return path;
    } catch { /* Check the next installation location. */ }
  }
  if (required) throw new Error(`${linkBrowsers[browser]}が見つかりません。インストールするか、別の連携ブラウザーを選んでください。`);
}

const loginBrowsers = ['chrome', 'msedge', 'firefox'];

export async function selectImportBrowser(selection, preferred) {
  if (selection === 'default') return preferred;
  if (selection !== 'auto' && !loginBrowsers.includes(selection)) throw new Error('一覧からログイン用ブラウザーを選んでください。');
  for (const id of selection === 'auto' ? loginBrowsers : [selection]) {
    const path = preferred?.id === id ? preferred.path : await findExecutable(id, selection !== 'auto');
    if (path) return { id, name: linkBrowsers[id], path };
  }
  throw new Error('Chrome、Edge、Firefoxのいずれかをインストールするか、ログイン用ブラウザーを選び直してください。');
}

async function launchSingle(browser, options, profile, path) {
  if (geckoBrowsers.has(browser)) {
    const executablePath = path ?? await findExecutable(browser);
    const { default: puppeteer } = await import('puppeteer-core');
    const instance = await puppeteer.launch({
      browser: 'firefox', executablePath, userDataDir: profile,
      headless: options.headless, timeout: options.timeout, defaultViewport: null,
    });
    return { instance, firefox: true };
  }
  const executable = path ? { executablePath: path } : !['chrome', 'msedge'].includes(browser)
    ? { executablePath: await findExecutable(browser) }
    : { channel: browser };
  const settings = { ...options, ...executable, args: ['--no-first-run', '--no-default-browser-check'] };
  try {
    const instance = await (profile ? chromium.launchPersistentContext(profile, settings) : chromium.launch(settings));
    return { instance, firefox: false };
  } catch (error) {
    if (!/executable|distribution|channel/i.test(error.message)) throw error;
    throw new Error(`${linkBrowsers[browser]}が見つかりません。インストールするか、別の連携ブラウザーを選んでください。`);
  }
}

function profileFor(choice, profile) {
  const legacy = process.platform === 'win32' ? 'msedge' : 'chrome';
  return profile && (choice.id === legacy ? profile : profile + '-' + choice.id);
}

export async function openLoginBrowser(choice, profile, url) {
  const directory = profileFor(choice, profile);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const args = geckoBrowsers.has(choice.id)
    ? ['--foreground', '--no-remote', '--new-instance', '--profile', directory, '--url', url]
    : ['--user-data-dir=' + directory, '--new-window', '--no-first-run', '--no-default-browser-check', url];
  // Sign-in runs in a regular browser process using the same dedicated profile.
  const child = spawn(choice.path, args, { detached: true, stdio: 'ignore' });
  await once(child, 'spawn');
  child.unref();
  return child;
}

export async function openImportSession(choice, profile) {
  if (typeof choice === 'string' || geckoBrowsers.has(choice.id)) {
    const { instance, firefox } = await launchBrowser(choice, { headless: false, timeout: 25_000, viewport: null }, profile);
    return { browser: instance, puppeteer: firefox };
  }
  const directory = profileFor(choice, profile);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const [{ default: puppeteer }, { PipeTransport }] = await Promise.all([
    import('puppeteer-core'), import('puppeteer-core/internal/node/PipeTransport.js'),
  ]);
  const child = spawn(choice.path, [
    '--user-data-dir=' + directory, '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  await once(child, 'spawn');
  try {
    const transport = new PipeTransport(child.stdio[3], child.stdio[4]);
    const browser = await puppeteer.connect({ transport, defaultViewport: null, protocolTimeout: 25_000 });
    return { browser, puppeteer: true };
  } catch (error) {
    child.kill();
    throw error;
  }
}

export async function launchBrowser(choice, options, profile) {
  if (typeof choice === 'object') {
    if (!choice.id) throw new Error('既定のブラウザーは自動連携に対応していません。公開URL、TXT、JSONからの取り込みを利用できます。');
    return launchSingle(choice.id, options, profileFor(choice, profile), choice.path);
  }
  if (choice !== 'auto') return launchSingle(choice, options, profile && profile + '-' + choice);
  for (const browser of automaticBrowsers) {
    try {
      // Keep the original Chromium profile for the automatic setting.
      return await launchSingle(browser, options, profile && (geckoBrowsers.has(browser) ? profile + '-auto-' + browser : profile));
    } catch (error) {
      if (!error.message.includes('が見つかりません。')) throw error;
    }
  }
  throw new Error('Chrome、Edge、Firefox、Floorpのいずれかをインストールしてください。');
}
