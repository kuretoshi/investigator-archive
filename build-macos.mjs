import { access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

if (process.platform !== 'darwin') {
  console.error('macOS版の .app は、使用するMacのターミナルから npm run build:mac を実行して作成してください。');
  process.exitCode = 1;
} else {
  const { default: builder } = await import('electron-builder');
  const { Arch, Platform, build } = builder;
  const root = fileURLToPath(new URL('.', import.meta.url));
  const arch = process.arch === 'arm64' ? Arch.arm64 : Arch.x64;
  await build({ projectDir: root, targets: Platform.MAC.createTarget(['dir'], arch), publish: 'never' });
  const bundle = join(root, 'dist', arch === Arch.arm64 ? 'mac-arm64' : 'mac', 'InvestigatorArchive.app');
  await access(bundle);
  console.log(`Finderでこのアプリを開いてください。\n${bundle}`);
}
