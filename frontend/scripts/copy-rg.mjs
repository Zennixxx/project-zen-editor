// Puts the ripgrep binary next to the app so internal/search can find it.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const name = process.platform === 'win32' ? 'rg.exe' : 'rg';
const source = join(root, 'node_modules', '@vscode', `ripgrep-${process.platform}-${process.arch}`, 'bin', name);
const target = join(root, '..', 'bin', name);

if (existsSync(source)) {
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
} else {
  console.warn(`ripgrep binary not found at ${source}; search needs rg on PATH`);
}
