// Fails when Graphite with the default accent or any toolbar swatch breaks WCAG AA on a defined token pair.
import { runnerImport } from 'vite';

const load = async (path) => (await runnerImport(path, { configFile: false, logLevel: 'silent' })).module;

const { ACCENT_SWATCHES } = await load('/src/theme/accentPresets.ts');
const { DEFAULT_ACCENT } = await load('/src/theme/accent.ts');
const { resolveTheme } = await load('/src/theme/resolver.ts');
const { checkContrast } = await load('/src/theme/contrast.ts');

let failures = 0;
for (const accent of new Set([DEFAULT_ACCENT, ...ACCENT_SWATCHES])) {
  const issues = checkContrast(resolveTheme({ accent }));
  failures += issues.length;
  console.log(`${accent}: ${issues.length ? `${issues.length} below threshold` : 'ok'}`);
  for (const i of issues) console.log(`  ${i.ratio.toFixed(2)} < ${i.min}  ${i.fg} (${i.fgColor}) on ${i.bg} (${i.bgColor})`);
}

if (failures) process.exit(1);
