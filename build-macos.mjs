import { access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';

if (process.platform !== 'darwin') {
  console.error('macOS版の .app は、使用するMacのターミナルから npm run build:mac を実行して作成してください。');
  process.exitCode = 1;
} else {
  const { default: builder } = await import('electron-builder');
  const { Arch, Platform, build } = builder;
  const root = fileURLToPath(new URL('.', import.meta.url));
  const output = resolve(root, process.env.TRPG_MAC_OUTPUT || 'dist');
  const arch = process.arch === 'arm64' ? Arch.arm64 : Arch.x64;
  // Keep the main executable and Electron helper names aligned on macOS.
  await build({
    projectDir: root,
    targets: Platform.MAC.createTarget(['dir'], arch),
    config: {
      productName: 'InvestigatorArchive',
      directories: { output },
      mac: { extendInfo: { CFBundleDisplayName: '探索者アーカイブ' } },
    },
    publish: 'never',
  });
  const bundle = join(output, arch === Arch.arm64 ? 'mac-arm64' : 'mac', 'InvestigatorArchive.app');
  await access(bundle);
  console.log(`Finderでこのアプリを開いてください。\n${bundle}`);
}
