import type { Breakpoint, LaunchConfig, StackFrameInfo } from '../../services/dap';
import { baseName } from '../explorer/store';

export type BreakpointGlyphKind = 'paused' | 'breakpoint' | 'conditional' | 'disabled' | 'unverified';

/** Normalizes slashes and Windows drive-letter casing so DAP paths match editor paths. */
export function normalizeDebugPath(path: string): string {
  const clean = path.replaceAll('\\', '/').replace(/\/+$/, '');
  return /^[A-Za-z]:/.test(clean) ? clean.toLowerCase() : clean;
}

export function sameDebugPath(a: string, b: string): boolean {
  if (!a || !b) return false;
  return normalizeDebugPath(a) === normalizeDebugPath(b);
}

/** Built-in fallback configurations shown when `.zen/launch.json` has none or no match. */
export function builtInConfigs(activeFile: string | null, folder: string): LaunchConfig[] {
  const lower = (activeFile ?? '').toLowerCase();
  const cwd = folder || '';
  const py: LaunchConfig = {
    name: 'Python: Current File',
    type: 'python',
    request: 'launch',
    program: '${file}',
    cwd,
    console: 'internalConsole',
  };
  const cs: LaunchConfig = {
    name: '.NET: Current Project',
    type: 'coreclr',
    request: 'launch',
    cwd,
    console: 'internalConsole',
  };
  if (lower.endsWith('.cs')) return [cs, py];
  return [py, cs];
}

/** Resolves the configuration to launch given the selected name, workspace configs, and active file. */
export function resolveLaunchConfig(selectedName: string, configs: readonly LaunchConfig[], activeFile: string | null, folder: string): LaunchConfig | null {
  const all = configs.length > 0 ? configs : builtInConfigs(activeFile, folder);
  if (selectedName) {
    const match = all.find((c) => c.name === selectedName);
    if (match) return match;
  }
  const lower = (activeFile ?? '').toLowerCase();
  if (lower.endsWith('.py')) {
    return all.find((c) => c.type === 'python') ?? all[0] ?? null;
  }
  if (lower.endsWith('.cs')) {
    return all.find((c) => c.type === 'coreclr' || c.type === 'csharp' || c.type === 'dotnet') ?? all[0] ?? null;
  }
  return all[0] ?? null;
}

export function breakpointGlyphKind(bp: Breakpoint, pausedHere: boolean, activeSession: boolean): BreakpointGlyphKind {
  if (pausedHere) return 'paused';
  if (!bp.enabled) return 'disabled';
  if (activeSession && !bp.verified) return 'unverified';
  if (bp.condition) return 'conditional';
  return 'breakpoint';
}

export function formatFrameLocation(frame: StackFrameInfo, folder: string): string {
  if (!frame.path) return frame.module ? `${frame.module}:${frame.line}` : `:${frame.line}`;
  const normFrame = normalizeDebugPath(frame.path);
  const normFolder = folder ? normalizeDebugPath(folder) : '';
  const name = normFolder && normFrame.startsWith(`${normFolder}/`) ? frame.path.slice(folder.replace(/[\\/]+$/, '').length + 1).replaceAll('\\', '/') : baseName(frame.path);
  return `${name}:${frame.line}`;
}
