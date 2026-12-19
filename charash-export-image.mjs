import { lookup } from 'node:dns/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';

const privateNetworks = new BlockList();
for (const [address, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
]) privateNetworks.addSubnet(address, bits);
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
for (const [address, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) {
  privateNetworks.addSubnet(address, bits, 'ipv6');
}

const maxBytes = 20_000_000;

async function imageResponse(url, signal) {
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('公開画像のURLを指定してください。');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const ip = isIP(host);
  const addresses = ip ? [{ address: host, family: ip }] : await lookup(host, { all: true });
  const publicAddresses = addresses.filter(({ address, family }) => {
    if (family === 4) return !privateNetworks.check(address);
    return family === 6 && globalV6.check(address, 'ipv6') && !privateNetworks.check(address, 'ipv6');
  });
  if (!publicAddresses.length) throw new Error('公開画像のURLを指定してください。');
  return new Promise((resolve, reject) => {
    const get = url.protocol === 'https:' ? httpsRequest : httpRequest;
    const request = get(url, { signal, headers: { accept: 'image/*' }, lookup: (_, options, done) => {
      if (options.all) done(null, publicAddresses);
      else done(null, publicAddresses[0].address, publicAddresses[0].family);
    } }, resolve);
    request.once('error', reject);
    request.end();
  });
}

async function downloadImage(url, redirects = 0, signal = AbortSignal.timeout(12_000)) {
  const response = await imageResponse(url, signal);
  const code = response.statusCode;
  try {
    if (code >= 300 && code < 400 && response.headers.location && redirects < 3) {
      response.destroy();
      return await downloadImage(new URL(response.headers.location, url), redirects + 1, signal);
    }
    if (code < 200 || code >= 300 || !/^image\//i.test(response.headers['content-type'] ?? '')) throw new Error('公開画像を取得できませんでした。');
    const chunks = [];
    let size = 0;
    for await (const chunk of response) {
      size += chunk.length;
      if (size > maxBytes) throw new Error('画像が20 MBを超えています。');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  } finally {
    response.destroy();
  }
}

export async function charashExportImage(portrait) {
  const encoded = /^data:image\/(?:png|jpeg|webp|gif);base64,([a-z0-9+/=]+)$/i.exec(portrait)?.[1];
  if (encoded && encoded.length > Math.ceil(maxBytes / 3) * 4) throw new Error('画像が20 MBを超えています。');
  const bytes = encoded ? Buffer.from(encoded, 'base64') : await downloadImage(new URL(portrait));
  if (bytes.length > maxBytes) throw new Error('画像が20 MBを超えています。');
  const header = bytes.toString('ascii', 0, 16);
  const type = bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ? 'png'
    : bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) ? 'jpeg'
      : /^GIF8[79]a/.test(header) ? 'gif'
        : header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP' ? 'webp'
          : /^.{4}ftypavi[fs]/s.test(header) ? 'avif' : '';
  if (!type) throw new Error('JPEG、PNG、WebP、GIF、AVIFのいずれかの画像を指定してください。');
  return { bytes, file: `images/portrait.${type}`, mimeType: `image/${type}` };
}
