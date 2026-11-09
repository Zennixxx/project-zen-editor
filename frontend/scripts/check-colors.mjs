// Fails when a component or stylesheet contains a raw color value. Colors must come from theme tokens.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const SKIP_DIRS = new Set(['theme', 'mock']);
const EXTENSIONS = new Set(['.tsx', '.css']);
const SKIP_FILES = new Set(['index.css']);
const RAW_COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/;
const NAMED = /\b(?:bg|text|border|ring|outline|fill|stroke|from|to|via|divide|shadow|accent|caret|decoration)-(?:white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|slate|zinc|neutral|stone|amber|lime|emerald|teal|cyan|sky|indigo|violet|fuchsia|rose)(?:-\d+)?\b/;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (!SKIP_DIRS.has(name)) yield* walk(path);
    } else if (EXTENSIONS.has(extname(name)) && !SKIP_FILES.has(name)) {
      yield path;
    }
  }
}

const problems = [];
for (const file of walk(root)) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (RAW_COLOR.test(line) || NAMED.test(line)) problems.push(`${relative(root, file)}:${i + 1}: ${line.trim()}`);
    });
}

if (problems.length) {
  console.error(`Raw colors found (use theme tokens instead):\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('No raw colors in components.');
