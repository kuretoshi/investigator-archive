import { chromium } from 'playwright-core';
import { fromCharaeno, fromHokanjo, fromIachara, toCharaenoTransfer, toHokanjo, toIachara } from './public/formats.mjs';
import { fromCharash, fromShinobi, toShinobi } from './public/game-formats.mjs';

const iaHost = 'https://iachara.com';
const iaApi = 'https://apiv3.iachara.com';
const hokanjo = 'https://charasheet.vampire-blood.net';
const charaeno = 'https://charaeno.com';
const charash = 'https://charash.jp';
const shinobi = 'https://character-sheets.appspot.com/shinobigami';
const editionPath = edition => edition === 7 ? '7th' : '6th';
const time = 25000;

export function sourceAddress(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('キャラクターシートのURLを入力してください。'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) throw new Error('キャラクターシートのURLを入力してください。');
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.replace(/\/$/, '');
  let match;
  if (host === 'charash.jp') {
    match = path.match(/^\/(?:view\/([\w-]{4,80})(?:\/emoklore)?|api\/v1\/characters\/([\w-]{4,80}))$/);
    if (match) {
      const id = match[1] || match[2];
      return { kind: 'charash', url: `${charash}/view/${id}/emoklore`, api: `${charash}/api/v1/characters/${id}` };
    }
  }
  if (host === 'emoklore.charasheet.jp') {
    match = path.match(/^\/view\/([\w-]{4,80})(?:\/emoklore)?$/);
    if (match) return { kind: 'charash', url: `${charash}/view/${match[1]}/emoklore`, api: `${charash}/api/v1/characters/${match[1]}` };
  }
  if (['character-sheets.appspot.com', 'pbx.character-sheets.appspot.com'].includes(host) && /^\/shinobigami\/(?:edit(?:\.html)?|display)$/.test(path)) {
    const key = url.searchParams.get('key');
    if (/^[A-Za-z0-9_-]{15,220}$/.test(key || '')) return { kind: 'shinobi', url: `${shinobi}/edit.html?key=${key}`, api: `${shinobi}/display?key=${key}&ajax=1` };
  }
  if (host === 'charaeno.com' || host === 'charaeno.sakasin.net') {
    match = path.match(/^\/(?:api\/v1\/)?([67])th\/([\w-]{21})(?:\/summary)?$/);
    if (match) return { kind: 'charaeno', url: `${charaeno}/${match[1]}th/${match[2]}`, api: `${charaeno}/api/v1/${match[1]}th/${match[2]}/summary`, edition: Number(match[1]) };
  }
  if (host === 'charasheet.vampire-blood.net') {
    match = path.match(/^\/([a-z\d]{3,80})(?:\.(?:html|txt|js))?$/i);
    if (match && !/^(?:list|help)$/i.test(match[1])) return { kind: 'hokanjo', url: `${hokanjo}/${match[1]}`, api: `${hokanjo}/${match[1]}.js` };
  }
  if (host === 'iachara.com') {
    match = path.match(/^\/(?:view\/(\d+)|(?:char|sns)\/(\d+)(?:\/view|\/edit)?|edit\/(\d+))$/);
    if (match) {
      const id = match[1] || match[2] || match[3];
      return { kind: 'iachara', url: `${iaHost}/view/${id}`, api: `${iaApi}/v3/charasheet/${id}` };
    }
  }
  throw new Error('対応サイトのキャラクターシートURLを指定してください。');
}

async function launch(options, profile) {
  const browsers = process.platform === 'win32' ? ['msedge', 'chrome'] : ['chrome', 'msedge'];
  for (const channel of browsers) {
    try {
      const settings = { ...options, channel, args: ['--no-first-run', '--no-default-browser-check'] };
      return await (profile ? chromium.launchPersistentContext(profile, settings) : chromium.launch(settings));
    } catch (error) {
      if (!/executable|distribution|channel/i.test(error.message)) throw error;
    }
  }
  throw new Error('Microsoft EdgeまたはGoogle Chromeをインストールしてください。');
}

const charashCache = new Map();
async function remoteJson(url, cache = null) {
  const saved = cache?.get(url);
  if (saved && Date.now() - saved.at < 60_000) return saved.data;
  const headers = saved?.etag ? { 'If-None-Match': saved.etag } : {};
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(11000), headers });
  if (saved && response.status === 304) {
    saved.at = Date.now();
    return saved.data;
  }
  if (!response.ok) throw new Error(`公開シートを取得できませんでした（HTTP ${response.status}）。`);
  const data = await response.text();
  if (data.length > 5_000_000) throw new Error('シートのデータが大きすぎます。');
  const parsed = JSON.parse(data);
  if (cache) {
    if (cache.size >= 20) cache.delete(cache.keys().next().value);
    cache.set(url, { at: Date.now(), etag: response.headers.get('etag'), data: parsed });
  }
  return parsed;
}

export async function importUrl(value) {
  const source = sourceAddress(value);
  if (source.kind === 'charash') return fromCharash(await remoteJson(source.api, charashCache), source.url);
  if (source.kind === 'shinobi') return fromShinobi(await remoteJson(source.api), source.url);
  if (source.kind === 'hokanjo') return fromHokanjo(await remoteJson(source.api), source.url);
  if (source.kind === 'charaeno') {
    try {
      return fromCharaeno(await remoteJson(source.api), source.edition, source.url);
    } catch {
      throw new Error('Charaenoの公開データを取得できませんでした。閲覧URLと公開範囲を確認してください。シートの「ココフォリア コマ」でコピーした駒JSONも取り込めます。');
    }
  }
  const browser = await launch({ headless: true, timeout: time });
  try {
    const page = await browser.newPage();
    const response = page.waitForResponse(r => r.url() === source.api && r.request().method() === 'GET', { timeout: time });
    const [reply] = await Promise.all([response, page.goto(source.url, { waitUntil: 'domcontentloaded', timeout: time })]);
    if (!reply.ok()) throw new Error(`いあきゃらの公開シートを取得できませんでした（HTTP ${reply.status()}）。`);
    return fromIachara(await reply.json(), source.url);
  } finally {
    await browser.close();
  }
}

export const templates = {
  iachara: () => iaHost + '/mypage',
  hokanjo: edition => `${hokanjo}/coc${edition === 7 ? '7' : ''}_pc_making.html`,
  charaeno: edition => `${charaeno}/${editionPath(edition)}/new`,
  shinobi: () => `${shinobi}/edit.html`,
};

export function fillShinobiForm(data) {
  const get = id => document.getElementById(id);
  const { learned, ...fields } = data;
  // Match the site's load sequence while preserving the explicitly chosen gaps.
  window.setAllData(fields);
  get('skills.fixout').checked = true;
  window.raceChange(get('base.race').value);
  window.styleChange(get('base.upperstyle').value);
  window.setAllData({ skills: fields.skills });
  for (const key of 'abcdef') window.gapClick(get('skills.' + key));
  window.outRowClick(get('skills.outRow'));
  window.outColumnClick(get('skills.outColumn'));
  window.setLearnedSkills(learned);
  for (const row of learned.filter(skill => skill.hiddenSkill)) {
    const rows = [...get('learned').tBodies[0].rows];
    const target = rows.find(tr => get(tr.id + '.id')?.value === row.id);
    if (target) {
      const hidden = get(target.id + '.hiddenSkill');
      hidden.checked = true;
      window.hiddenSkillChange(hidden.id, true);
    }
  }
  for (let i = 0; i < 6; i++) {
    const damage = get('skills.damage.check' + i);
    if (damage.checked) window.setDamage(damage);
  }
  [...get('personalities').tBodies[0].rows].forEach((row, index) => {
    const relation = fields.personalities[index];
    const direction = get(row.id + '.direction');
    if (!relation || !direction) return;
    window.emotionDirChange(direction.id, direction.value);
    get(row.id + '.emotion').value = relation.emotion;
  });
  // Unlisted is the default for a draft. The user can change it before registering.
  get('display').checked = true;
  get('base.name').scrollIntoView({ block: 'center' });
  return get('base.name').value;
}

async function applyShinobi(page, sheet, includeMemo, includeSecrets) {
  await page.waitForFunction(() => document.getElementById('skills.row10.name5')?.textContent === '呪術'
    && !document.getElementById('sendButton').disabled && typeof window.setLearnedSkills === 'function', {}, { timeout: time });
  await page.evaluate(fillShinobiForm, toShinobi(sheet, includeMemo, includeSecrets));
}

// Runs inside the official form. This edits the draft without invoking its save action.
export function fillHokanjoForm(payload) {
  const form = window.f;
  const controls = key => [...form.elements].filter(control => control.name === key);
  const set = (element, value) => { if (element && value !== undefined) element.value = value; };
  const ensure = (table, field, count) => {
    const missing = count - controls(field + '[]').length;
    for (let i = 0; i < missing; i++) window.insertRow(table, true);
    if (controls(field + '[]').length < count) throw new Error('入力欄を追加できませんでした。');
  };
  if (payload.game === 'coc7') ensure('arts', 'SKAN', payload.SKAN.length);
  else {
    for (const [letter, table] of Object.entries({ B: 'battle', F: 'find', A: 'act', C: 'commu', K: 'know' })) {
      ensure(table + '_arts', 'T' + letter + 'AName', payload['T' + letter + 'AName'].length);
    }
  }
  ensure('arms', 'arms_name', payload.arms_name.length);
  ensure('item', 'item_name', payload.item_name.length);
  for (const [key, value] of Object.entries(payload)) {
    if (Array.isArray(value) || ['game', 'dmg_bonus', 'build_bonus', 'SAN_Max'].includes(key) || /^NP\d+$/.test(key)) continue;
    const [field] = controls(key);
    set(field, value);
  }
  window.chgBonus();
  for (const [key, rows] of Object.entries(payload)) {
    if (!Array.isArray(rows) || /^(?:SKAP|T[A-Z]AP)$/.test(key)) continue;
    const fields = controls(key + '[]');
    rows.forEach((value, index) => set(fields[index], value));
  }
  if (payload.game === 'coc7') {
    controls('SL_skill_line').forEach((field, i) => { field.selectedIndex = Number(payload.SKLN[i] || 0); });
    window.chgGinouTA();
    window.calcStatusBonus();
  } else {
    for (const letter of 'BFACK') window['chgT' + letter + 'A']();
  }
  window.chgSAN();
  window.chgItemTankaKosu();
  for (const key of ['SAN_Max', 'dmg_bonus', 'build_bonus']) if (payload[key] !== '') set(controls(key)[0], payload[key]);
  form.pc_name.scrollIntoView({ block: 'center' });
  return {
    name: form.pc_name.value,
    skills: payload.game === 'coc7' ? controls('SKAN[]').filter(input => input.value).length : Object.keys(payload).filter(key => /^T.AName$/.test(key)).reduce((n, key) => n + controls(key + '[]').filter(input => input.value).length, 0),
  };
}

async function applyHokanjo(page, sheet, includeMemo) {
  await page.waitForFunction(() => window.f?.pc_name && typeof window.chgBonus === 'function', {}, { timeout: time });
  await page.evaluate(fillHokanjoForm, toHokanjo(sheet, includeMemo));
}

async function applyCharaeno(page, sheet, includeMemo) {
  if (!page.url().startsWith(templates.charaeno(sheet.edition))) throw new Error('Charaenoにログインし、連携用ブラウザーの新規作成画面を開いてください。');
  const marker = hokanjo + '/TRPGArchiveLocalDraft';
  const responseRoute = marker + '.js';
  const handler = route => route.fulfill({ json: toCharaenoTransfer(sheet, includeMemo),
    headers: { 'access-control-allow-origin': charaeno, 'content-type': 'application/json' } });
  await page.route(responseRoute, handler);
  const dialogHandler = async dialog => { await dialog.accept(); };
  page.on('dialog', dialogHandler);
  try {
    await page.getByRole('button', { name: 'インポート', exact: true }).first().click({ timeout: 9000 });
    await page.locator('#import-url').fill(marker, { timeout: 9000 });
    const reply = page.waitForResponse(r => r.url() === responseRoute && r.ok(), { timeout: 9000 });
    await Promise.all([reply, page.getByRole('button', { name: 'インポート', exact: true }).last().click({ timeout: 9000 })]);
    await page.locator('#import-url').waitFor({ state: 'hidden', timeout: 9000 });
    await page.locator('textarea').evaluateAll((fields, prefix) => {
      const field = fields.find(element => element.value.startsWith(prefix));
      if (!field) return;
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(field, field.value.slice(prefix.length));
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }, 'URL: ' + marker + '\n\n');
  } finally {
    page.off('dialog', dialogHandler);
    await page.unroute(responseRoute, handler);
  }
}

export async function applyIachara(page, sheet, includeMemo) {
  const match = page.url().match(/^https:\/\/iachara\.com\/edit\/(\d+)(?:[?#].*)?$/);
  if (!match) throw new Error(`連携用ブラウザーでいあきゃらの「キャラを作る(${sheet.edition}版)」を押し、編集画面を開いてください。`);
  const target = iaApi + '/v3/charasheet/' + match[1];
  let error = '';
  let filled = false;
  const handler = async route => {
    if (route.request().method() !== 'GET') { await route.continue(); return; }
    const response = await route.fetch({ timeout: time });
    const raw = await response.json().catch(() => null);
    if (!raw?.success || !raw.data?.data?.profile) error = 'いあきゃらで編集できるシートを開いてください。';
    else if (raw.data.data.version !== editionPath(sheet.edition)) error = 'ローカルシートと同じ版の編集画面を開いてください。';
    if (error) { await route.fulfill({ response }); return; }
    const headers = { ...response.headers() };
    delete headers['content-length'];
    delete headers['content-encoding'];
    const data = toIachara(sheet, raw.data.data, includeMemo);
    await route.fulfill({ status: response.status(), headers, json: { ...raw, data: { ...raw.data, name: sheet.name, data } } });
    filled = true;
  };
  await page.route(target, handler);
  try {
    const reply = page.waitForResponse(r => r.url() === target && r.request().method() === 'GET', { timeout: time });
    await Promise.all([reply, page.reload({ waitUntil: 'domcontentloaded', timeout: time })]);
    // Wait for the editor to consume the response before removing the route.
    if (!error) await page.locator('#profile').waitFor({ state: 'attached', timeout: time });
    if (error || !filled) throw new Error(error || 'いあきゃらの編集画面を読み込めませんでした。');
  } finally {
    await page.unroute(target, handler);
  }
}

export function createBridge(profile) {
  let context;
  let opening;
  const tabs = new Map();
  async function open(site, sheet, includeMemo, includeSecrets) {
    if (!Object.hasOwn(templates, site)) throw new Error('正しい出力先を選んでください。');
    if (!context) {
      opening ??= launch({ headless: false, timeout: time, viewport: null }, profile)
        .then(browser => {
          context = browser;
          context.once('close', () => { context = null; tabs.clear(); });
          return browser;
        }).finally(() => { opening = null; });
      await opening;
    }
    const page = context.pages().find(tab => tab.url() === 'about:blank') ?? await context.newPage();
    tabs.set(site, page);
    await page.goto(templates[site](sheet.edition), { waitUntil: 'domcontentloaded', timeout: time });
    await page.bringToFront();
    if (site === 'hokanjo') { await applyHokanjo(page, sheet, includeMemo); return { applied: true }; }
    if (site === 'shinobi') { await applyShinobi(page, sheet, includeMemo, includeSecrets); return { applied: true }; }
    if (site === 'charaeno' && page.url().startsWith(templates.charaeno(sheet.edition))) {
      await applyCharaeno(page, sheet, includeMemo);
      return { applied: true };
    }
    return { applied: false };
  }
  async function apply(site, sheet, includeMemo) {
    const page = tabs.get(site);
    if (!page || page.isClosed()) throw new Error('アプリの「連携ブラウザーを開く」から出力先を開いてください。');
    await page.bringToFront();
    if (site === 'iachara') await applyIachara(page, sheet, includeMemo);
    else if (site === 'charaeno') {
      if (page.url().startsWith(charaeno) && !page.url().startsWith(templates.charaeno(sheet.edition))) {
        await page.goto(templates.charaeno(sheet.edition), { waitUntil: 'domcontentloaded', timeout: time });
      }
      await applyCharaeno(page, sheet, includeMemo);
    } else throw new Error('キャラクター保管所は連携ブラウザーを開くと入力されます。');
    return { applied: true };
  }
  return { open, apply, close: async () => { await context?.close(); } };
}
