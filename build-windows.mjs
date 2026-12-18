import { copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import builder from 'electron-builder';

const { Arch, Platform, build } = builder;
const root = fileURLToPath(new URL('.', import.meta.url));
process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL ??= '3';
await build({ projectDir: root, targets: Platform.WINDOWS.createTarget(['portable'], Arch.x64), publish: 'never' });
await copyFile(new URL('dist/InvestigatorArchive.exe', import.meta.url), new URL('InvestigatorArchive.exe', import.meta.url));
