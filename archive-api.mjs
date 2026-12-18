import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { backupFormat, normalize } from './public/model.mjs';
import { parseImport } from './public/formats.mjs';
import { createBridge, importUrl } from './bridge.mjs';
import { importCharashZip } from './archive-import.mjs';

export const scheme = 'trpg-archive';
export const origin = scheme + '://archive';
const assets = join(dirname(fileURLToPath(import.meta.url)), 'public');
const staticFiles = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.mjs': ['app.mjs', 'text/javascript; charset=utf-8'],
  '/model.mjs': ['model.mjs', 'text/javascript; charset=utf-8'],
  '/game-rules.mjs': ['game-rules.mjs', 'text/javascript; charset=utf-8'],
  '/game-formats.mjs': ['game-formats.mjs', 'text/javascript; charset=utf-8'],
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

function simplify(error, message) {
  return /[ぁ-んァ-ヶ一-龠]/.test(error.message) ? error.message : message;
}

export function createArchive(dataDirectory) {
  const file = join(dataDirectory, 'characters.json');
  const previous = join(dataDirectory, 'characters.previous.json');
  const bridge = createBridge(join(dataDirectory, 'browser'));
  let mutations = Promise.resolve();
  let exporting = false;

  async function readLibrary() {
    try {
      const data = JSON.parse(await readFile(file, 'utf8'));
      if (data.format === backupFormat && data.version === 1 && Array.isArray(data.sheets)) return data;
    } catch (error) {
      if (error.code === 'ENOENT') return { format: backupFormat, version: 1, sheets: [] };
    }
    throw new RequestError(500, '保存ファイルを読み込めません。data フォルダの characters.json と characters.previous.json を確認してください。');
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
      if (!['POST', 'PUT', 'DELETE'].includes(method)) throw new RequestError(404, 'ページが見つかりません。');
      if (request.headers.get('x-trpg-app') !== 'local') throw new RequestError(403, 'アプリから操作してください。');
      const body = await requestBody(request);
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
          const items = body.url ? [await importUrl(body.url)] : body.zip ? importCharashZip(body.zip) : parseImport(String(body.text ?? ''), body.rule ?? body.edition);
          return json(items.map(item => ({ ...item, name: item.name || '無名の探索者' })));
        } catch (error) {
          throw new RequestError(422, simplify(error, '公開範囲とURLを確認してください。TXTまたはココフォリア駒JSONも取り込めます。'));
        }
      }
      if (path === '/api/import/save' && method === 'POST') {
        if (!Array.isArray(body.sheets) || !body.sheets.length) throw new RequestError(400, '読み込むシートがありません。');
        return json(await changeLibrary(sheets => {
          const value = body.sheets.map(item => createRecord(item));
          return { value, sheets: [...sheets, ...value] };
        }), 201);
      }
      const exportPath = path.match(/^\/api\/export\/(iachara|hokanjo|charaeno|shinobi)\/(open|apply)$/);
      if (exportPath && method === 'POST') {
        if (exporting) throw new RequestError(409, '他のサイト出力を処理中です。');
        const [, site, action] = exportPath;
        const record = createRecord(body.sheet);
        if (record.system !== (site === 'shinobi' ? 'shinobigami' : 'coc')) throw new RequestError(422, 'このゲームシステムに対応した出力先を選んでください。');
        exporting = true;
        try {
          return json(await bridge[action](record, body.includeMemo === true, site === 'shinobi' && body.includeSecrets === true));
        } catch (error) {
          throw new RequestError(422, simplify(error, '連携用ブラウザーの表示を確認し、同じ版の編集画面でやり直してください。'));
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

  return { handle, close: async () => { await mutations; await bridge.close(); } };
}
