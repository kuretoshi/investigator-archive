import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';
import { backupFormat, defaultPaletteTemplate, normalize } from './public/model.mjs';
import { parseImport } from './public/formats.mjs';
import { createBridge, importPages, importUrl, sourceAddress, templates, watchBulkImport } from './bridge.mjs';
import { charashFileLimit, charashToken, toCharash } from './public/game-formats.mjs';
import { ruleKey, ruleOptions } from './public/game-rules.mjs';
import { identifyBrowser, selectImportBrowser } from './link-browser.mjs';
import { importCharashZip } from './archive-import.mjs';
import { fromCharashText, isCharashText } from './charash-text.mjs';
import { charashExportImage } from './charash-export-image.mjs';

export const scheme = 'trpg-archive';
export const origin = scheme + '://archive';
const assets = join(dirname(fileURLToPath(import.meta.url)), 'public');
const staticFiles = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.mjs': ['app.mjs', 'text/javascript; charset=utf-8'],
  '/model.mjs': ['model.mjs', 'text/javascript; charset=utf-8'],
  '/game-rules.mjs': ['game-rules.mjs', 'text/javascript; charset=utf-8'],
  '/game-formats.mjs': ['game-formats.mjs', 'text/javascript; charset=utf-8'],
  '/extra-formats.mjs': ['extra-formats.mjs', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
};

const secureHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https: http:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
};

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function json(value, status = 200) {
  return Response.json(value, { status, headers: secureHeaders });
}

async function requestBody(request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') throw new RequestError(415, 'JSONを指定してください。');
  let length = 0;
  const chunks = [];
  for await (const chunk of request.body ?? []) {
    length += chunk.length;
    if (length > 48_000_000) throw new RequestError(413, 'データが大きすぎます。');
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch { /* Report invalid JSON and invalid request shapes consistently. */ }
  throw new RequestError(400, 'データの形式が正しくありません。');
}

function createRecord(sheet, old) {
  if (!sheet || typeof sheet !== 'object' || Array.isArray(sheet)) throw new RequestError(400, 'シートの形式が正しくありません。');
  const data = normalize(sheet);
  if (!data.name) throw new RequestError(400, '探索者名を入力してください。');
  const now = new Date().toISOString();
  return { ...data, id: old?.id ?? randomUUID(), createdAt: old?.createdAt ?? now, updatedAt: now, revision: (old?.revision ?? 0) + 1 };
}

async function charashExportFiles(records, { includeMemo, update, includePortrait, replacePortrait }) {
  const files = [];
  const contents = {};
  let textBytes = 0;
  let imageBytes = 0;
  for (const [index, record] of records.entries()) {
    const payload = toCharash(record, includeMemo, update);
    const folder = records.length === 1 ? '' : `${index + 1}/`;
    if (includePortrait && record.portrait && (!payload.charash || replacePortrait)) {
      let image;
      try { image = await charashExportImage(record.portrait); }
      catch (error) { throw new RequestError(422, `「${record.name}」の立ち絵を出力できませんでした。${simplify(error, '画像URLを確認するか、画像ファイルから登録してください。')}`); }
      imageBytes += image.bytes.length;
      if (imageBytes > 60_000_000) throw new RequestError(413, '立ち絵が合計60 MBを超えています。シートを分けて出力してください。');
      contents[folder + image.file] = image.bytes;
      payload.images = [{ file: image.file, mimeType: image.mimeType, label: '立ち絵', main: true }];
    }
    const text = JSON.stringify(payload);
    const size = Buffer.byteLength(text);
    if (size > 5_000_000) throw new RequestError(413, `「${record.name}」の出力データが5 MBを超えています。`);
    textBytes += size;
    if (textBytes > 20_000_000) throw new RequestError(413, '出力データが合計20 MBを超えています。シートを分けて出力してください。');
    contents[folder + 'character.json'] = Buffer.from(text);
    files.push({ name: records.length === 1 ? 'character.json' : `${String(index + 1).padStart(3, '0')}.json`, text });
  }
  const zip = () => Buffer.from(zipSync(contents, { level: 0 })).toString('base64');
  return { files: imageBytes ? [{ name: 'character.zip', base64: zip() }] : files, zip };
}

function simplify(error, message) {
  return /[ぁ-んァ-ヶ一-龠]/.test(error.message) ? error.message : message;
}

function externalKey(sheet, site) {
  if (!sheet.source?.url) return '';
  if (site === 'charash') {
    const id = charashToken(sheet.source.url);
    return id ? id + '/' + ruleKey(sheet) : '';
  }
  try {
    const source = sourceAddress(sheet.source.url);
    return source.kind === 'iachara' ? source.url : '';
  } catch { return ''; }
}

function newExternalSheets(incoming, saved, site) {
  const existing = new Set(saved.map(sheet => externalKey(sheet, site)).filter(Boolean));
  return incoming.filter(sheet => {
    const key = externalKey(sheet, site);
    if (key && existing.has(key)) return false;
    if (key) existing.add(key);
    return true;
  });
}

export function createArchive(dataDirectory, { getDefaultBrowser, openExternal } = {}) {
  const file = join(dataDirectory, 'characters.json');
  const previous = join(dataDirectory, 'characters.previous.json');
  const paletteFile = join(dataDirectory, 'palette-templates.json');
  const bridges = new Map();
  let mutations = Promise.resolve();
  let exporting = false;
  const pendingImports = new Map();
  const watchingImports = new Map();

  async function browserChoice() {
    if (!getDefaultBrowser) return 'auto';
    return identifyBrowser(await getDefaultBrowser().catch(() => ({})));
  }

  function bridgeFor(choice) {
    const key = typeof choice === 'string' ? choice : choice.id;
    if (!key) throw new RequestError(422, '既定のブラウザーは自動連携に対応していません。サイトで書き出したファイルを取り込めます。');
    if (!bridges.has(key)) bridges.set(key, createBridge(join(dataDirectory, 'browser'), choice));
    return bridges.get(key);
  }

  async function openUnsupportedBrowser(choice, url) {
    if (typeof choice === 'string' || choice.id || !openExternal) return false;
    await openExternal(url);
    return true;
  }

  async function closeImportBrowser(close) {
    await close().catch(error => console.error(error.message));
  }

  async function discardImport(site) {
    watchingImports.get(site)?.abort();
    const previous = pendingImports.get(site);
    pendingImports.delete(site);
    if (previous) await closeImportBrowser(previous.close);
  }

  async function previewImport(site, result, close, signal) {
    const library = await readLibrary();
    signal?.throwIfAborted();
    const candidates = newExternalSheets(result.sheets, library.sheets, site);
    if (candidates.length) pendingImports.set(site, { sheets: candidates, close });
    else await closeImportBrowser(close);
    return json({
      sheets: candidates.map(sheet => site === 'iachara'
        ? { name: sheet.name, edition: sheet.edition, skills: sheet.skills.length }
        : { name: sheet.name, system: sheet.system, edition: sheet.edition }),
      skipped: result.sheets.length - candidates.length, failed: result.failed,
      ...(site === 'charash' ? { characters: result.characters } : {}),
    });
  }

  async function readLibrary() {
    try {
      const data = JSON.parse(await readFile(file, 'utf8'));
      if (data.format === backupFormat && data.version === 1 && Array.isArray(data.sheets)) return data;
    } catch (error) {
      if (error.code === 'ENOENT') return { format: backupFormat, version: 1, sheets: [] };
    }
    throw new RequestError(500, '保存ファイルを読み込めません。data フォルダの characters.json と characters.previous.json を確認してください。');
  }

  async function readPalettes() {
    try {
      const templates = JSON.parse(await readFile(paletteFile, 'utf8'));
      if (templates && typeof templates === 'object' && !Array.isArray(templates)) return templates;
    } catch (error) {
      if (error.code === 'ENOENT') return {};
    }
    throw new RequestError(500, 'チャットパレット設定ファイルを読み込めませんでした。');
  }

  function savePalette(rule, { layout, line }) {
    if (!Object.hasOwn(ruleOptions, rule) || typeof layout !== 'string' || typeof line !== 'string'
      || layout.length > 30_000 || line.length > 500 || /[\r\n]/u.test(line)) {
      throw new RequestError(422, 'テンプレートは3万文字まで、自動判定行の書式は1行・500文字まで入力できます。');
    }
    const next = mutations.then(async () => {
      const templates = await readPalettes();
      const defaults = defaultPaletteTemplate(rule);
      if (layout === defaults.layout && line === defaults.line) delete templates[rule];
      else templates[rule] = { layout, line };
      await mkdir(dataDirectory, { recursive: true });
      const staging = paletteFile + '.tmp';
      await writeFile(staging, JSON.stringify(templates, null, 2), 'utf8');
      await rename(staging, paletteFile);
      return templates;
    });
    mutations = next.catch(() => {});
    return next;
  }

  function changeLibrary(transform) {
    const next = mutations.then(async () => {
      const existing = await readLibrary();
      const { sheets, value } = transform(existing.sheets);
      await mkdir(dataDirectory, { recursive: true });
      const staging = join(dataDirectory, 'characters.tmp');
      await writeFile(staging, JSON.stringify(existing, null, 2), 'utf8');
      await rename(staging, previous);
      await writeFile(staging, JSON.stringify({ format: backupFormat, version: 1, sheets }, null, 2), 'utf8');
      await rename(staging, file);
      return value;
    });
    mutations = next.catch(() => {});
    return next;
  }

  async function handle(request) {
    try {
      const url = new URL(request.url);
      if (url.protocol !== scheme + ':' || url.host !== 'archive' || url.username || url.password) throw new RequestError(403, 'アプリからアクセスしてください。');
      const path = url.pathname;
      const method = request.method;
      if (method === 'GET' && Object.hasOwn(staticFiles, path)) {
        const [name, type] = staticFiles[path];
        return new Response(await readFile(join(assets, name)), { headers: { ...secureHeaders, 'Content-Type': type } });
      }
      if (request.initiatorOrigin !== origin) throw new RequestError(403, 'アプリから操作してください。');
      if (path === '/api/library' && method === 'GET') return json(await readLibrary());
      if (path === '/api/settings/palettes' && method === 'GET') return json(await readPalettes());
      if (!['POST', 'PUT', 'DELETE'].includes(method)) throw new RequestError(404, 'ページが見つかりません。');
      if (request.headers.get('x-trpg-app') !== 'local') throw new RequestError(403, 'アプリから操作してください。');
      const body = await requestBody(request);
      const palette = /^\/api\/settings\/palettes\/(\w+)$/.exec(path);
      if (palette && method === 'PUT') return json(await savePalette(palette[1], body));
      if (path === '/api/sheets' && method === 'POST') {
        return json(await changeLibrary(sheets => {
          const value = createRecord(body);
          return { value, sheets: [...sheets, value] };
        }), 201);
      }
      const id = path.match(/^\/api\/sheets\/([a-f0-9-]{36})$/)?.[1];
      if (id && (method === 'PUT' || method === 'DELETE')) {
        return json(await changeLibrary(sheets => {
          const old = sheets.find(sheet => sheet.id === id);
          if (!old) throw new RequestError(404, '探索者が見つかりません。');
          if (body.revision !== old.revision) throw new RequestError(409, 'シートが更新されています。再読み込みしてから保存してください。');
          if (method === 'DELETE') return { value: { ok: true }, sheets: sheets.filter(item => item.id !== id) };
          const value = createRecord(body, old);
          return { value, sheets: sheets.map(item => item.id === id ? value : item) };
        }));
      }
      if (path === '/api/import' && method === 'POST') {
        try {
          const text = String(body.text ?? '');
          const items = body.url ? [await importUrl(body.url, await browserChoice())]
            : body.zip ? importCharashZip(body.zip)
              : isCharashText(text) ? [fromCharashText(text)] : parseImport(text, body.rule ?? body.edition);
          return json(items.map(item => ({ ...item, name: item.name || '無名の探索者' })));
        } catch (error) {
          throw new RequestError(422, simplify(error, '公開範囲とURLを確認してください。TXTまたはココフォリア駒JSONも取り込めます。'));
        }
      }
      const batchImport = /^\/api\/import\/(iachara|charash)\/(open|watch|preview|save|cancel)$/.exec(path);
      if (batchImport && method === 'POST') {
        const [, site, action] = batchImport;
        const siteName = site === 'iachara' ? 'いあきゃら' : 'キャラッシュ';
        if (action === 'cancel') {
          await discardImport(site);
          return json({ ok: true });
        }
        if (action === 'save') {
          const batch = pendingImports.get(site);
          if (!batch?.sheets.length) throw new RequestError(400, '追加するシートがありません。先にキャラ一覧を読み込んでください。');
          const added = await changeLibrary(sheets => {
            const value = newExternalSheets(batch.sheets, sheets, site).map(item => createRecord(item));
            return { value, sheets: [...sheets, ...value] };
          });
          if (pendingImports.get(site) === batch) {
            pendingImports.delete(site);
            await closeImportBrowser(batch.close);
          }
          return json(added, 201);
        }
        if (action === 'watch') {
          if (watchingImports.has(site)) throw new RequestError(409, 'ログイン待ちの取り込みがあります。');
          const controller = new AbortController();
          watchingImports.set(site, controller);
          let close;
          try {
            const previous = pendingImports.get(site);
            pendingImports.delete(site);
            if (previous) await closeImportBrowser(previous.close);
            const choice = await selectImportBrowser(body.browser ?? 'auto', await browserChoice());
            controller.signal.throwIfAborted();
            if (await openUnsupportedBrowser(choice, importPages[site])) return json({ manual: true });
            const watched = await watchBulkImport(site, choice, join(dataDirectory, 'browser-import-' + site), controller.signal);
            close = watched.close;
            return await previewImport(site, watched.result, close, controller.signal);
          } catch (error) {
            if (close) await closeImportBrowser(close);
            if (controller.signal.aborted) return json({ cancelled: true });
            throw new RequestError(422, simplify(error, siteName + 'でログインとキャラ一覧を確認できませんでした。ブラウザーを選び直すか、書き出したファイルを取り込んでください。'));
          } finally {
            watchingImports.delete(site);
          }
        }
        await discardImport(site);
        let close;
        try {
          const choice = await selectImportBrowser(body.browser ?? 'default', await browserChoice());
          if (action === 'open') {
            if (await openUnsupportedBrowser(choice, importPages[site])) return json({ manual: true });
            const opened = await bridgeFor(choice).openImportLogin(site);
            return json({ ...opened, browser: choice.id, browserName: choice.name });
          }
          const bridge = bridgeFor(choice);
          close = () => bridge.closeImport(site);
          const result = await (site === 'iachara' ? bridge.readIacharaList() : bridge.readCharashList());
          return await previewImport(site, result, close);
        } catch (error) {
          if (close) await closeImportBrowser(close);
          if (error instanceof RequestError) throw error;
          const context = action === 'open' ? 'ログイン用ブラウザーを開けませんでした。' : 'キャラ一覧を読み込めませんでした。';
          throw new RequestError(422, simplify(error, siteName + 'の' + context));
        }
      }
      if (path === '/api/import/save' && method === 'POST') {
        if (!Array.isArray(body.sheets) || !body.sheets.length) throw new RequestError(400, '読み込むシートがありません。');
        return json(await changeLibrary(sheets => {
          const value = body.sheets.map(item => createRecord(item));
          return { value, sheets: [...sheets, ...value] };
        }), 201);
      }
      const exportPath = path.match(/^\/api\/export\/(iachara|hokanjo|charaeno|charash|shinobi|insane|dx3)\/(open|apply|file)$/);
      if (exportPath && method === 'POST') {
        if (exporting) throw new RequestError(409, '他のサイト出力を処理中です。');
        const [, site, action] = exportPath;
        if (site === 'charash' && action === 'apply') throw new RequestError(404, 'キャラッシュではインポート確認画面を使用します。');
        if (action === 'file' && site !== 'charash') throw new RequestError(404, '出力先を確認してください。');
        exporting = true;
        try {
          const batch = site === 'charash' && action === 'open' && Object.hasOwn(body, 'ids');
          let records;
          if (batch) {
            if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > charashFileLimit || body.ids.some(id => typeof id !== 'string')) {
              throw new RequestError(400, `出力するシートを1〜${charashFileLimit}件選んでください。`);
            }
            const current = new Map((await readLibrary()).sheets.map(sheet => [sheet.id, sheet]));
            records = [...new Set(body.ids)].map(id => {
              const saved = current.get(id);
              if (!saved) throw new RequestError(404, '選んだシートが見つかりません。ライブラリーを開き直してください。');
              return createRecord(saved);
            });
          } else {
            records = [createRecord(body.sheet)];
          }
          const allowedSystem = { shinobi: 'shinobigami', insane: 'insane', dx3: 'dx3' }[site] ?? 'coc';
          const fileExport = action === 'file';
          if (records.some(record => record.system !== allowedSystem && !(fileExport && record.system === 'emoklore'))) {
            throw new RequestError(422, 'このゲームシステムに対応した出力先を選んでください。');
          }
          if (site === 'charash') {
            const { files, zip } = await charashExportFiles(records, {
              includeMemo: body.includeMemo === true, update: !batch && body.updateCharash === true,
              includePortrait: body.includePortrait === true, replacePortrait: body.replacePortrait === true,
            });
            if (fileExport) return json(files[0]);
            const choice = await browserChoice();
            if (await openUnsupportedBrowser(choice, templates.charash())) {
              if (!batch) return json({ manual: true });
              return json({ manual: true, zip: files[0].base64 ?? zip() });
            }
            return json(await bridgeFor(choice).previewCharashExport(files));
          }
          const choice = await browserChoice();
          const [record] = records;
          if (action === 'open' && await openUnsupportedBrowser(choice, templates[site](record.edition))) {
            return json({ manual: true });
          }
          const bridge = bridgeFor(choice);
          return json(await bridge[action](site, record, body.includeMemo === true, site === 'shinobi' && body.includeSecrets === true));
        } catch (error) {
          if (error instanceof RequestError) throw error;
          throw new RequestError(422, simplify(error, site === 'charash'
            ? 'キャラッシュのインポート確認画面を開けませんでした。ブラウザーの表示を確認してください。'
            : '連携用ブラウザーの表示を確認し、同じ版の編集画面でやり直してください。'));
        } finally {
          exporting = false;
        }
      }
      throw new RequestError(404, 'ページが見つかりません。');
    } catch (error) {
      if (error.status == null) console.error(error.message);
      return json({ error: error.status ? error.message : '処理できませんでした。保存先の空き容量やアクセス権を確認してください。' }, error.status || 500);
    }
  }

  return { handle, close: async () => {
    await mutations;
    for (const site of Object.keys(importPages)) await discardImport(site);
    await Promise.all([...bridges.values()].map(bridge => bridge.close()));
  } };
}
