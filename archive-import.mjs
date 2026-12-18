import { unzipSync } from 'fflate';
import { fromCharash } from './public/game-formats.mjs';

const allowedImage = /(?:^|\/)images\/[^/]+\.(png|jpeg|jpg|gif|webp)$/i;

export function importCharashZip(encoded) {
  if (typeof encoded !== 'string' || encoded.length > 40_000_000) throw new Error('ZIPファイルが大きすぎます。');
  let files;
  let size = 0;
  let count = 0;
  try {
    files = unzipSync(Buffer.from(encoded, 'base64'), {
      filter(entry) {
        const isSheet = /(?:^|\/)character\.json$/i.test(entry.name);
        if (!isSheet && !allowedImage.test(entry.name)) return false;
        if (isSheet && entry.originalSize > 5_000_000) throw new Error('キャラクターJSONが大きすぎます。');
        if (!isSheet && entry.originalSize > 2_500_000) return false;
        size += entry.originalSize;
        if (size > 18_000_000 || ++count > 100) throw new Error('ZIPファイルの展開量が上限を超えました。');
        return true;
      },
    });
  } catch (error) {
    if (/[ぁ-んァ-ヶ一-龠]/u.test(error.message)) throw error;
    throw new Error('ZIPファイルを読み込めませんでした。');
  }
  const sheets = [];
  for (const [file, bytes] of Object.entries(files)) {
    if (!/(?:^|\/)character\.json$/i.test(file)) continue;
    let raw;
    try { raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
    catch { throw new Error('ZIPに含まれるキャラクターJSONの形式が正しくありません。'); }
    if (!raw?.systems?.emoklore) continue;
    const sheet = fromCharash(raw);
    const image = Array.isArray(raw.images) ? raw.images.find(row => allowedImage.test(row?.file || ''))?.file : '';
    const imageFile = file.slice(0, file.lastIndexOf('/') + 1) + image;
    const extension = image?.match(allowedImage)?.[1]?.toLowerCase();
    if (extension && Object.hasOwn(files, imageFile)) {
      const type = extension === 'jpg' ? 'jpeg' : extension;
      sheet.portrait = `data:image/${type};base64,${Buffer.from(files[imageFile]).toString('base64')}`;
    }
    sheets.push(sheet);
  }
  if (!sheets.length) throw new Error('エモクロアTRPGのキャラッシュ形式JSONがZIPに含まれていません。');
  return sheets;
}
