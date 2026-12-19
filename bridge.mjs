import { launchBrowser, openImportSession, openLoginBrowser } from './link-browser.mjs';
import { fromCharaeno, fromHokanjo, fromIachara, toCharaenoTransfer, toHokanjo, toIachara } from './public/formats.mjs';
import { charashSystems, charashToken, fromCharash, fromCharashSheets, fromShinobi, toShinobi } from './public/game-formats.mjs';
import { fromDxWarehouse, fromDxYtsheet, fromInsaneWarehouse, toExtraWarehouse } from './public/extra-formats.mjs';
import { importCharashZip } from './archive-import.mjs';

const iaHost = 'https://iachara.com';
const iaApi = 'https://apiv3.iachara.com';
const hokanjo = 'https://charasheet.vampire-blood.net';
const charaeno = 'https://charaeno.com';
const charash = 'https://charash.jp';
const shinobi = 'https://character-sheets.appspot.com/shinobigami';
const warehouse = 'https://character-sheets.appspot.com';
const editionPath = edition => edition === 7 ? '7th' : '6th';
const time = 25000;
const navigation = { waitUntil: 'domcontentloaded', timeout: time };

export function sourceAddress(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('キャラクターシートのURLを入力してください。'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) throw new Error('キャラクターシートのURLを入力してください。');
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.replace(/\/$/, '');
  let match;
  if (host === 'charash.jp') {
    match = path.match(/^\/(?:view\/([\w-]{4,80})(?:\/(emoklore|gaiacare|coc6|coc7|10_st))?|api\/v1\/characters\/([\w-]{4,80}))$/);
    if (match) {
      const id = match[1] || match[3];
      const system = match[2];
      return { kind: 'charash', system, url: `${charash}/view/${id}${system ? '/' + system : ''}`, api: `${charash}/api/v1/characters/${id}` };
    }
  }
  if (host === 'emoklore.charasheet.jp') {
    match = path.match(/^\/view\/([\w-]{4,80})(?:\/emoklore)?$/);
    if (match) return { kind: 'charash', system: 'emoklore', url: `${charash}/view/${match[1]}/emoklore`, api: `${charash}/api/v1/characters/${match[1]}` };
  }
  const warehouseSheet = /^\/(shinobigami|insane|dx3)\/(?:edit(?:\.html)?|display)$/.exec(path);
  if (['character-sheets.appspot.com', 'pbx.character-sheets.appspot.com'].includes(host) && warehouseSheet) {
    const key = url.searchParams.get('key');
    const game = warehouseSheet[1];
    if (/^[A-Za-z0-9_-]{15,220}$/.test(key || '')) return {
      kind: game === 'shinobigami' ? 'shinobi' : game,
      url: `${warehouse}/${game}/edit.html?key=${key}`, api: `${warehouse}/${game}/display?key=${key}&ajax=1`,
    };
  }
  if (host === 'charaeno.com' || host === 'charaeno.sakasin.net') {
    match = path.match(/^\/(?:api\/v1\/)?([67])th\/([\w-]{21})(?:\/summary)?$/);
    if (match) return { kind: 'charaeno', url: `${charaeno}/${match[1]}th/${match[2]}`, api: `${charaeno}/api/v1/${match[1]}th/${match[2]}/summary`, edition: Number(match[1]) };
  }
  if (host === 'charasheet.vampire-blood.net') {
    match = path.match(/^\/([a-z\d]{3,80})(?:\.(?:html|txt|js))?$/i);
    if (match && !/^(?:list|help)$/i.test(match[1])) return { kind: 'hokanjo', url: `${hokanjo}/${match[1]}`, api: `${hokanjo}/${match[1]}.js` };
  }
  if (['yutorize.work', 'yutorize.2-d.jp'].includes(host) && path === '/ytsheet/dx3rd') {
    const id = url.searchParams.get('id');
    if (/^[A-Za-z0-9_-]{1,80}$/.test(id || '')) {
      const sheet = `https://yutorize.work/ytsheet/dx3rd/?id=${id}`;
      return { kind: 'ytsheet', url: sheet, api: sheet + '&mode=json' };
    }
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

const charashCache = new Map();
let insaneSkillNames;
function loadInsaneSkillNames() {
  insaneSkillNames ??= fetch(warehouse + '/insane/js/insane.js', { redirect: 'error', signal: AbortSignal.timeout(7000) })
    .then(async response => {
      if (!response.ok) throw new Error('特技名の一覧を取得できませんでした。');
      const text = await response.text();
      if (text.length > 1_000_000) throw new Error('特技名の一覧が大きすぎます。');
      const names = {};
      for (const [, row, values] of text.matchAll(/\brow(10|[0-9])\s*:\s*\{([^{}]*)\}/g)) {
        for (const [, column, name] of values.matchAll(/"name([0-5])"\s*:\s*"([^"\\]+)"/g)) names[`skills.row${row}.name${column}`] = name;
      }
      if (!Object.keys(names).length) throw new Error('特技名の形式を読み込めませんでした。');
      return names;
    }).catch(() => { insaneSkillNames = undefined; return {}; });
  return insaneSkillNames;
}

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

export async function importUrl(value, browserChoice = 'auto') {
  const source = sourceAddress(value);
  if (source.kind === 'charash') {
    const raw = await remoteJson(source.api, charashCache);
    if (source.system) return fromCharash(raw, source.url, source.system);
    const [sheet] = fromCharashSheets(raw, source.url);
    if (!sheet) throw new Error('対応するキャラッシュのゲームシステムが含まれていません。');
    return sheet;
  }
  if (source.kind === 'shinobi') return fromShinobi(await remoteJson(source.api), source.url);
  if (source.kind === 'insane') {
    const [raw, names] = await Promise.all([remoteJson(source.api), loadInsaneSkillNames()]);
    return fromInsaneWarehouse(raw, source.url, names);
  }
  if (source.kind === 'dx3') return fromDxWarehouse(await remoteJson(source.api), source.url);
  if (source.kind === 'ytsheet') return fromDxYtsheet(await remoteJson(source.api), source.url);
  if (source.kind === 'hokanjo') return fromHokanjo(await remoteJson(source.api), source.url);
  if (source.kind === 'charaeno') {
    try {
      return fromCharaeno(await remoteJson(source.api), source.edition, source.url);
    } catch {
      throw new Error('Charaenoの公開データを取得できませんでした。閲覧URLと公開範囲を確認してください。シートの「ココフォリア コマ」でコピーした駒JSONも取り込めます。');
    }
  }
  const choice = typeof browserChoice === 'object' && !browserChoice.id ? 'auto' : browserChoice;
  const { instance: browser } = await launchBrowser(choice, { headless: true, timeout: time });
  try {
    const page = await browser.newPage();
    const response = page.waitForResponse(r => r.url() === source.api && r.request().method() === 'GET', { timeout: time });
    const [reply] = await Promise.all([response, page.goto(source.url, navigation)]);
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
  charash: () => charash + '/',
  shinobi: () => `${shinobi}/edit.html`,
  insane: () => `${warehouse}/insane/edit.html`,
  dx3: () => `${warehouse}/dx3/edit.html`,
};
export const importPages = { iachara: iaHost + '/mypage', charash: charash + '/' };

export function readCharashPageList() {
  if (location.origin !== 'https://charash.jp' || location.pathname !== '/') return null;
  const count = [...document.querySelectorAll('.cs-hlabel b')]
    .map(node => node.textContent.trim().match(/^(\d+)\s*人$/u)).find(Boolean);
  if (!count) return null;
  const ids = new Set();
  for (const link of document.querySelectorAll('.cs-grid a[href]')) {
    const url = new URL(link.href);
    if (url.origin !== location.origin) continue;
    const match = url.pathname.match(/^\/(?:edit|view)\/([\w-]{4,80})(?:\/[\w-]+)?\/?$/u);
    if (match) ids.add(match[1]);
  }
  return { total: Number(count[1]), ids: [...ids] };
}

export async function downloadCharashCharacters({ ids, systems }) {
  if (location.origin !== 'https://charash.jp' || location.pathname !== '/') return { status: 401 };
  const response = await fetch('/api/export/json', {
    method: 'POST', credentials: 'same-origin', redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tokens: ids, systems, includeImages: false,
      groups: ['basic', 'memos', 'spoilerMemos', 'sessions', 'belongings', 'records'] }),
    signal: AbortSignal.timeout(40000),
  });
  if (!response.ok || !response.body) return { status: response.status };
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 16_000_000) {
      await reader.cancel();
      return { status: 413 };
    }
    chunks.push(value);
  }
  const binary = [];
  for (const chunk of chunks) {
    for (let offset = 0; offset < chunk.length; offset += 0x4000) {
      binary.push(String.fromCharCode(...chunk.subarray(offset, offset + 0x4000)));
    }
  }
  return { status: response.status, base64: btoa(binary.join('')) };
}

export function convertIacharaList(rows) {
  if (!Array.isArray(rows)) throw new Error('いあきゃらのキャラ一覧を読み込めませんでした。ログイン状態を確認してください。');
  const sheets = new Map();
  let failed = 0;
  for (const row of rows) {
    const id = String(row?.id ?? '');
    if (sheets.has(id)) continue;
    try {
      if (!/^\d+$/.test(id)) throw new Error('キャラクターIDがありません。');
      const sheet = fromIachara(row.data, `${iaHost}/view/${id}`);
      if (!sheet.name) sheet.name = String(row.name ?? '').trim() || '無名の探索者';
      sheets.set(id, sheet);
    } catch {
      failed++;
    }
  }
  return { sheets: [...sheets.values()], failed };
}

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

function waitForPage(page, firefox, condition, timeout = time, signal) {
  return firefox
    ? page.waitForFunction(condition, { timeout, signal })
    : page.waitForFunction(condition, undefined, { timeout });
}

async function stageCharashExport(page, firefox, entries) {
  const gear = '.cs-gear button[aria-label="設定メニュー"]';
  const dialog = '[role="dialog"][aria-label="インポート"]';
  await page.click(gear);
  await waitForPage(page, firefox, () => [...document.querySelectorAll('.cs-gear button')]
    .some(button => button.textContent.trim() === 'インポート' && button.getClientRects().length));
  await page.evaluate(() => {
    [...document.querySelectorAll('.cs-gear button')]
      .find(button => button.textContent.trim() === 'インポート' && button.getClientRects().length)?.click();
  });
  await waitForPage(page, firefox, () => !!document.querySelector('[role="dialog"][aria-label="インポート"] input[type="file"]:enabled'));
  const attached = await page.evaluate(({ selector, entries }) => {
    if (location.origin !== 'https://charash.jp' || location.pathname !== '/') return false;
    const input = document.querySelector(selector + ' input[type="file"]:enabled');
    if (!input) return false;
    const files = new DataTransfer();
    for (const { name, text, base64 } of entries) {
      const content = base64 ? Uint8Array.from(atob(base64), char => char.charCodeAt(0)) : text;
      files.items.add(new File([content], name, { type: base64 ? 'application/zip' : 'application/json' }));
    }
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }, { selector: dialog, entries });
  if (!attached) throw new Error('キャラッシュのインポート画面を開き直してください。');
  const checked = await waitForPage(page, firefox, () => {
    const dialog = document.querySelector('[role="dialog"][aria-label="インポート"]');
    if (!dialog) return false;
    const counts = dialog.textContent.match(/インポート可能\s*(\d+)\s*\/\s*(\d+)\s*件\s*エラー\s*(\d+)\s*\/\s*\d+\s*件/u);
    if (counts && Number(counts[2]) > 0) return { ready: Number(counts[1]), total: Number(counts[2]), failed: Number(counts[3]) };
    return dialog.querySelector('p.text-cs-red') ? { error: true } : false;
  });
  const result = await checked.jsonValue();
  if (result.error) throw new Error('キャラッシュで出力内容の確認に失敗しました。ブラウザーのインポート画面を確認してください。');
  return result;
}

async function applyShinobi(page, sheet, includeMemo, includeSecrets, firefox) {
  await waitForPage(page, firefox, () => document.getElementById('skills.row10.name5')?.textContent === '呪術'
    && !document.getElementById('sendButton').disabled && typeof window.setLearnedSkills === 'function');
  const name = await page.evaluate(fillShinobiForm, toShinobi(sheet, includeMemo, includeSecrets));
  if (name !== sheet.name) throw new Error('倉庫のフォームにキャラクター名を反映できませんでした。');
}

export function fillExtraWarehouseForm({ system, payload }) {
  const get = id => document.getElementById(id);
  let unmatchedSkills = 0;
  if (system === 'insane') {
    const { learned, ...data } = payload;
    window.setAllData(data);
    if (typeof window.setFormat === 'function') window.setFormat(!!data.basicformat);
    const cells = [...document.querySelectorAll('span.clickcolumn[id^="skills.row"]')];
    const selected = learned.flatMap(row => {
      const match = cells.find(cell => cell.textContent.trim() === row.name)
        ?? (row.name.startsWith('特技表 ') ? cells.find(cell => cell.id === row.id) : null);
      if (!match) { unmatchedSkills++; return []; }
      return [{ id: match.id }];
    });
    window.setLearnedSkills(selected);
    if (typeof window.styleChange === 'function') window.styleChange(get('base.curiosity').value);
    if (typeof window.gapClick === 'function') for (const key of 'abcdef') window.gapClick(get('skills.' + key));
  } else {
    const { base } = payload;
    const syndromes = Object.fromEntries(Object.entries(base.syndromes).map(([key, { syndrome }]) => {
      const options = [...(get('base.syndromes.' + key + '.syndrome')?.options ?? [])];
      return [key, { syndrome: options.find(option => option.value === syndrome || option.text.trim() === syndrome)?.value ?? '' }];
    }));
    window.setAllData({ ...payload, base: { ...base, syndromes } });
  }
  if (get('display')) get('display').checked = true;
  get('base.name').scrollIntoView({ block: 'center' });
  return { name: get('base.name').value, unmatchedSkills };
}

async function applyExtraWarehouse(page, sheet, includeMemo, firefox) {
  await waitForPage(page, firefox, () => document.getElementById('base.name') &&
    document.getElementById('sendButton')?.disabled === false && typeof window.setAllData === 'function');
  const result = await page.evaluate(fillExtraWarehouseForm, { system: sheet.system, payload: toExtraWarehouse(sheet, includeMemo) });
  if (result.name !== sheet.name) throw new Error('倉庫のフォームにキャラクター名を反映できませんでした。');
  return { applied: true, unmatchedSkills: result.unmatchedSkills };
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

async function applyHokanjo(page, sheet, includeMemo, firefox) {
  await waitForPage(page, firefox, () => window.f?.pc_name && typeof window.chgBonus === 'function');
  const result = await page.evaluate(fillHokanjoForm, toHokanjo(sheet, includeMemo));
  if (result?.name !== sheet.name) throw new Error('保管所のフォームに探索者名を反映できませんでした。');
}

async function routeCharaeno(page, url, payload, firefox) {
  const headers = { 'access-control-allow-origin': charaeno, 'content-type': 'application/json' };
  if (firefox) {
    const handler = request => request.url() === url
      ? request.respond({ status: 200, headers, body: JSON.stringify(payload) })
      : request.continue();
    page.on('request', handler);
    await page.setRequestInterception(true);
    return async () => {
      await page.setRequestInterception(false);
      page.off('request', handler);
    };
  }
  const handler = route => route.fulfill({ json: payload, headers });
  await page.route(url, handler);
  return () => page.unroute(url, handler);
}

async function applyCharaeno(page, sheet, includeMemo, firefox) {
  if (!page.url().startsWith(templates.charaeno(sheet.edition))) throw new Error('Charaenoにログインし、連携用ブラウザーの新規作成画面を開いてください。');
  const marker = hokanjo + '/TRPGArchiveLocalDraft';
  const responseRoute = marker + '.js';
  const unroute = await routeCharaeno(page, responseRoute, toCharaenoTransfer(sheet, includeMemo), firefox);
  const timeout = 9000;
  const clickImport = async (last = false) => {
    if (!firefox) {
      const buttons = page.getByRole('button', { name: 'インポート', exact: true });
      return (last ? buttons.last() : buttons.first()).click({ timeout });
    }
    const button = await page.waitForFunction(last => {
      const buttons = [...document.querySelectorAll('button')].filter(button => button.textContent.trim() === 'インポート'
        && !button.disabled && button.getClientRects().length);
      return last ? buttons.at(-1) : buttons[0];
    }, { timeout }, last);
    try { await button.asElement().click(); }
    finally { await button.dispose(); }
  };
  const dialogHandler = async dialog => { await dialog.accept(); };
  page.on('dialog', dialogHandler);
  try {
    await clickImport();
    if (firefox) await page.locator('#import-url').setTimeout(timeout).fill(marker);
    else await page.locator('#import-url').fill(marker, { timeout });
    const reply = page.waitForResponse(r => r.url() === responseRoute && r.ok(), { timeout });
    await Promise.all([reply, clickImport(true)]);
    if (firefox) await page.waitForSelector('#import-url', { hidden: true, timeout });
    else await page.locator('#import-url').waitFor({ state: 'hidden', timeout });
    await page.evaluate(prefix => {
      const field = [...document.querySelectorAll('textarea')].find(element => element.value.startsWith(prefix));
      if (!field) return;
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(field, field.value.slice(prefix.length));
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }, 'URL: ' + marker + '\n\n');
  } finally {
    page.off('dialog', dialogHandler);
    await unroute();
  }
}

function iacharaDraft(raw, sheet, includeMemo) {
  if (!raw?.success || !raw.data?.data?.profile) throw new Error('いあきゃらで編集できるシートを開いてください。');
  if (raw.data.data.version !== editionPath(sheet.edition)) throw new Error('ローカルシートと同じ版の編集画面を開いてください。');
  const data = toIachara(sheet, raw.data.data, includeMemo);
  return { ...raw, data: { ...raw.data, name: sheet.name, data } };
}

async function applyIacharaFirefox(page, target, sheet, includeMemo) {
  const bridge = 'investigatorArchiveDraft';
  const editorUrl = page.url();
  let error;
  let filled = false;
  await page.exposeFunction(bridge, raw => {
    try {
      const draft = iacharaDraft(raw, sheet, includeMemo);
      filled = true;
      return draft;
    } catch (failure) {
      error = failure;
      return raw;
    }
  });
  let script;
  try {
    script = await page.evaluateOnNewDocument((bridge, target, editorUrl) => {
      if (window.top !== window || location.href !== editorUrl) return;
      const fetchPage = window.fetch;
      window.fetch = async function (input, options) {
        const response = await fetchPage.call(this, input, options);
        const url = typeof input === 'string' ? input : input.url ?? input.href;
        const method = options?.method ?? input.method ?? 'GET';
        if (url !== target || method.toUpperCase() !== 'GET' || !response.ok) return response;
        window.fetch = fetchPage;
        const json = await response.clone().json();
        const draft = await window[bridge](json);
        const headers = new Headers(response.headers);
        headers.delete('content-length');
        headers.delete('content-encoding');
        return new Response(JSON.stringify(draft), { status: response.status, headers });
      };
    }, bridge, target, editorUrl);
    const reply = page.waitForResponse(r => r.url() === target && r.request().method() === 'GET', { timeout: time });
    await Promise.all([reply, page.reload(navigation)]);
    await page.waitForSelector('#profile', { timeout: time });
    if (error || !filled) throw error ?? new Error('いあきゃらの編集画面を読み込めませんでした。');
  } finally {
    if (script) await page.removeScriptToEvaluateOnNewDocument(script.identifier).catch(() => {});
    await page.removeExposedFunction(bridge).catch(() => {});
  }
}

export async function applyIachara(page, sheet, includeMemo, firefox = false) {
  const match = page.url().match(/^https:\/\/iachara\.com\/edit\/(\d+)(?:[?#].*)?$/);
  if (!match) throw new Error(`連携用ブラウザーでいあきゃらの「キャラを作る(${sheet.edition}版)」を押し、編集画面を開いてください。`);
  const target = iaApi + '/v3/charasheet/' + match[1];
  if (firefox) return applyIacharaFirefox(page, target, sheet, includeMemo);
  let error = '';
  let filled = false;
  const handler = async route => {
    if (route.request().method() !== 'GET') { await route.continue(); return; }
    const response = await route.fetch({ timeout: time });
    const raw = await response.json().catch(() => null);
    let draft;
    try { draft = iacharaDraft(raw, sheet, includeMemo); }
    catch (failure) { error = failure.message; await route.fulfill({ response }); return; }
    const headers = { ...response.headers() };
    delete headers['content-length'];
    delete headers['content-encoding'];
    await route.fulfill({ status: response.status(), headers, json: draft });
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

export function createBridge(profile, browserChoice = 'auto') {
  let context;
  let firefox;
  let opening;
  let loginBrowser;
  let loginSite;
  const importTabs = new Map();
  const tabs = new Map();
  async function ensureContext() {
    if (loginBrowser) throw new Error('キャラ一覧が表示されたら、ログイン用ブラウザーを終了してからアプリに戻ってください。');
    if (!context) {
      opening ??= launchBrowser(browserChoice, { headless: false, timeout: time, viewport: null }, profile)
        .then(({ instance: browser, firefox: isFirefox }) => {
          context = browser;
          firefox = isFirefox;
          context.once(firefox ? 'disconnected' : 'close', () => { context = null; tabs.clear(); importTabs.clear(); });
          return browser;
        }).finally(() => { opening = null; });
      await opening;
    }
    return context;
  }
  async function openTab(url) {
    const browser = await ensureContext();
    const page = (await browser.pages()).find(tab => tab.url() === 'about:blank') ?? await browser.newPage();
    await page.goto(url, navigation);
    return page;
  }
  async function open(site, sheet, includeMemo, includeSecrets) {
    if (!Object.hasOwn(templates, site)) throw new Error('正しい出力先を選んでください。');
    const page = await openTab(templates[site](sheet.edition));
    tabs.set(site, page);
    await page.bringToFront();
    if (site === 'hokanjo') { await applyHokanjo(page, sheet, includeMemo, firefox); return { applied: true }; }
    if (site === 'shinobi') { await applyShinobi(page, sheet, includeMemo, includeSecrets, firefox); return { applied: true }; }
    if (site === 'insane' || site === 'dx3') return applyExtraWarehouse(page, sheet, includeMemo, firefox);
    if (site === 'charaeno' && page.url().startsWith(templates.charaeno(sheet.edition))) {
      await applyCharaeno(page, sheet, includeMemo, firefox);
      return { applied: true };
    }
    return { applied: false };
  }
  async function apply(site, sheet, includeMemo) {
    const page = tabs.get(site);
    if (!page || page.isClosed()) throw new Error('アプリの「連携ブラウザーを開く」から出力先を開いてください。');
    await page.bringToFront();
    if (site === 'iachara') await applyIachara(page, sheet, includeMemo, firefox);
    else if (site === 'charaeno') {
      if (page.url().startsWith(charaeno) && !page.url().startsWith(templates.charaeno(sheet.edition))) {
        await page.goto(templates.charaeno(sheet.edition), { waitUntil: 'domcontentloaded', timeout: time });
      }
      await applyCharaeno(page, sheet, includeMemo, firefox);
    } else throw new Error('キャラクター保管所は連携ブラウザーを開くと入力されます。');
    return { applied: true };
  }
  async function openImportTab(site) {
    let page = importTabs.get(site);
    if (!page || page.isClosed()) {
      page = await openTab(importPages[site]);
      importTabs.set(site, page);
    }
    await page.bringToFront();
    return page;
  }

  async function closeImport(site) {
    const page = importTabs.get(site);
    importTabs.delete(site);
    if (!context || !page || page.isClosed()) return;
    const pages = await context.pages();
    const otherPages = pages.some(tab => tab !== page && !tab.isClosed() && !['about:blank', 'about:newtab'].includes(tab.url()));
    if (otherPages) await page.close();
    else await context.close();
  }

  async function openImportLogin(site) {
    if (typeof browserChoice === 'string') {
      await openImportTab(site);
      return { ok: true };
    }
    if (loginBrowser && loginSite !== site) throw new Error('開いているログイン用ブラウザーを終了してから、もう一度開いてください。');
    if (!loginBrowser) {
      await opening;
      await context?.close();
      importTabs.clear();
      const child = await openLoginBrowser(browserChoice, profile, importPages[site]);
      loginBrowser = child;
      loginSite = site;
      child.once('exit', () => { loginBrowser = undefined; loginSite = undefined; });
    }
    return { ok: true, login: true };
  }
  async function previewCharashExport(entries) {
    if (loginBrowser) return openImportLogin('charash');
    let page = tabs.get('charash');
    if (!page || page.isClosed()) {
      page = await openTab(templates.charash());
      tabs.set('charash', page);
    } else {
      await page.goto(templates.charash(), navigation);
    }
    await page.bringToFront();
    await waitForPage(page, firefox, () => !!document.querySelector('.cs-gear button[aria-label="設定メニュー"], a[href="/login"]')
      || location.pathname === '/login');
    if (!await page.evaluate(() => location.origin === 'https://charash.jp' && location.pathname === '/'
      && !!document.querySelector('.cs-gear button[aria-label="設定メニュー"]'))) {
      if (typeof browserChoice === 'string') throw new Error('キャラッシュにログインしてから、もう一度直接出力してください。');
      return openImportLogin('charash');
    }
    return { preview: true, ...await stageCharashExport(page, firefox, entries) };
  }
  return { open, apply, previewCharashExport, openImportLogin, closeImport,
    readIacharaList: async () => loadIacharaList(await openImportTab('iachara')),
    readCharashList: async () => loadCharashList(await openImportTab('charash'), firefox),
    close: async () => { await context?.close(); } };
}

const iacharaResponse = (reply, path) => reply.url() === iaApi + path && reply.request().method() === 'GET';

async function iacharaSignedIn(reply) {
  if (!iacharaResponse(reply, '/v3/user/information') || !(reply.ok() || reply.status() === 304)) return false;
  const id = (await reply.json().catch(() => null))?.id;
  return typeof id === 'string' && !!id && id !== 'GUEST';
}

async function loadIacharaList(page) {
  const loginMessage = 'いあきゃらのログイン状態を確認できませんでした。ログイン用ブラウザーを開き直してください。';
  if (!page || page.isClosed() || page.url().split(/[?#]/)[0].replace(/\/$/, '') !== templates.iachara()) {
    throw new Error(loginMessage);
  }
  // The site's own page sends these requests. Guest sessions can also get a list.
  const response = path => page.waitForResponse(reply => iacharaResponse(reply, path), { timeout: time });
  // Firefox BiDi can report a revalidated response as 304 with its cached body.
  const usable = reply => reply.ok() || reply.status() === 304;
  let reply;
  try {
    const account = response('/v3/user/information').then(async result => {
      if (!await iacharaSignedIn(result)) throw new Error(loginMessage);
    });
    [, reply] = await Promise.all([
      account,
      response('/v3/user/charasheet'),
      page.reload(navigation),
    ]);
  } catch {
    throw new Error(loginMessage);
  }
  if (!usable(reply)) throw new Error(loginMessage);
  return convertIacharaList(await reply.json());
}

async function loadCharashList(page, firefox) {
  const loginMessage = 'キャラッシュのログイン状態を確認できませんでした。ログイン用ブラウザーを開き直してください。';
  try {
    await waitForPage(page, firefox, () => !!document.querySelector('.cs-hlabel b, a[href="/login"]') || location.pathname === '/login');
  } catch { throw new Error(loginMessage); }
  const list = await page.evaluate(readCharashPageList);
  if (!list) throw new Error(loginMessage);
  if (list.ids.length !== list.total) throw new Error('キャラッシュの一覧から全員を確認できませんでした。一覧の絞り込みを解除するか、書き出したZIPを取り込んでください。');
  const sheets = [];
  for (let i = 0; i < list.ids.length; i += 80) {
    const ids = list.ids.slice(i, i + 80);
    const response = await page.evaluate(downloadCharashCharacters, { ids, systems: charashSystems });
    if (response.status === 401 || response.status === 403) throw new Error(loginMessage);
    if (response.status === 429) throw new Error('キャラッシュの書き出し回数の上限に達しました。時間を空けてから再試行してください。');
    if (!response.base64) throw new Error(`キャラッシュから一覧データを書き出せませんでした（HTTP ${response.status}）。`);
    const contents = Buffer.from(response.base64, 'base64');
    const records = contents.subarray(0, 2).toString('ascii') === 'PK'
      ? importCharashZip(response.base64, { allowEmpty: true, jsonOnly: true })
      : fromCharashSheets(JSON.parse(contents.toString('utf8')));
    const requested = new Set(ids);
    sheets.push(...records.filter(sheet => sheet.name && requested.has(charashToken(sheet.source.url))));
  }
  const imported = new Set(sheets.map(sheet => charashToken(sheet.source.url)).filter(Boolean));
  return { sheets, characters: list.total, failed: Math.max(0, list.total - imported.size) };
}

export async function watchBulkImport(site, choice, profile, signal) {
  signal.throwIfAborted();
  const { browser, puppeteer } = await openImportSession(choice, profile);
  let closing;
  const close = () => closing ??= browser.close();
  const stopped = Promise.withResolvers();
  const abort = () => stopped.reject(signal.reason);
  const disconnect = () => stopped.reject(new Error('ログイン用ブラウザーが閉じられました。'));
  const disconnectEvent = puppeteer ? 'disconnected' : 'close';
  signal.addEventListener('abort', abort, { once: true });
  browser.once(disconnectEvent, disconnect);
  const read = async () => {
    signal.throwIfAborted();
    const page = (await browser.pages())[0] ?? await browser.newPage();
    const loginTimeout = 5 * 60_000;
    const login = site === 'iachara'
      ? page.waitForResponse(iacharaSignedIn, { timeout: loginTimeout, ...(puppeteer ? { signal } : {}) })
      : waitForPage(page, puppeteer, () => location.origin === 'https://charash.jp' && location.pathname === '/'
        && !!document.querySelector('.cs-gear button[aria-label="設定メニュー"]'), loginTimeout, signal);
    await Promise.all([login, page.goto(importPages[site], navigation)]);
    return site === 'iachara' ? loadIacharaList(page) : loadCharashList(page, puppeteer);
  };
  try {
    const result = await Promise.race([read(), stopped.promise]);
    signal.throwIfAborted();
    return { result, close };
  } catch (error) {
    await close().catch(() => {});
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
    browser.off(disconnectEvent, disconnect);
  }
}
