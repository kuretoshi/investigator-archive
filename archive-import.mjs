import { unzipSync } from 'fflate';
import { charashMainImage, fromCharashSheets } from './public/game-formats.mjs';
import { charashTextHasEmoklore, fromCharashText, isCharashText } from './charash-text.mjs';

const allowedImage = /(?:^|\/)images\/[^/]+\.(png|jpeg|jpg|gif|webp)$/i;
const characterJson = /(?:^|\/)character\.json$/i;

export function importCharashZip(encoded, { allowEmpty = false, jsonOnly = false } = {}) {
  if (typeof encoded !== 'string' || encoded.length > 40_000_000) throw new Error('ZIPファイルが大きすぎます。');
  let files;
  let size = 0;
  let count = 0;
  try {
    files = unzipSync(Buffer.from(encoded, 'base64'), {
      filter(entry) {
        const isSheet = jsonOnly ? /\.json$/i.test(entry.name) : characterJson.test(entry.name) || /\.txt$/i.test(entry.name);
        if (!isSheet && (jsonOnly || !allowedImage.test(entry.name))) return false;
        if (isSheet && entry.originalSize > 5_000_000) throw new Error('キャラクターのデータファイルが大きすぎます。');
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
    if (/\.txt$/i.test(file)) {
      let text;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch { text = new TextDecoder('shift_jis').decode(bytes); }
      if (isCharashText(text) && charashTextHasEmoklore(text)) sheets.push(fromCharashText(text));
      continue;
    }
    if (!(jsonOnly ? /\.json$/i.test(file) : characterJson.test(file))) continue;
    let raw;
    try { raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
    catch { throw new Error('ZIPに含まれるキャラクターJSONの形式が正しくありません。'); }
    if (raw?.format !== 'charash-character') continue;
    const records = fromCharashSheets(raw);
    const folder = file.slice(0, file.lastIndexOf('/') + 1);
    const image = charashMainImage(raw, row => allowedImage.test(row.file || '') && Object.hasOwn(files, folder + row.file))?.file;
    const imageFile = folder + image;
    const extension = image?.match(allowedImage)?.[1]?.toLowerCase();
    if (extension && Object.hasOwn(files, imageFile)) {
      const type = extension === 'jpg' ? 'jpeg' : extension;
      const portrait = `data:image/${type};base64,${Buffer.from(files[imageFile]).toString('base64')}`;
      for (const record of records) record.portrait = portrait;
    }
    sheets.push(...records);
  }
  if (!sheets.length && !allowEmpty) throw new Error('ZIPに対応するキャラッシュ形式のシートが含まれていません。');
  return sheets;
}
