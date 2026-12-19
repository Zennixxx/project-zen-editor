import { describe, expect, it } from 'vitest';
import type { Breakpoint, LaunchConfig } from '../../services/dap';
import { breakpointGlyphKind, builtInConfigs, formatFrameLocation, normalizeDebugPath, resolveLaunchConfig, sameDebugPath } from './model';

describe('debug model', () => {
  it('normalizes and compares Windows and POSIX paths', () => {
    expect(normalizeDebugPath('D:\\Proj\\src\\app.py')).toBe('d:/proj/src/app.py');
    expect(sameDebugPath('D:\\Proj\\app.py', 'd:/proj/app.py')).toBe(true);
    expect(sameDebugPath('/home/user/app.py', '/home/user/other.py')).toBe(false);
    expect(sameDebugPath('', '/home/user/app.py')).toBe(false);
  });

  it('orders built-in configs by active file language', () => {
    expect(builtInConfigs('D:\\proj\\Program.cs', 'D:\\proj')[0]?.type).toBe('coreclr');
    expect(builtInConfigs('D:\\proj\\main.py', 'D:\\proj')[0]?.type).toBe('python');
  });

  it('resolves selected or language-matching launch configuration', () => {
    const custom: LaunchConfig[] = [
      { name: 'API', type: 'coreclr', request: 'launch' },
      { name: 'Worker', type: 'python', request: 'launch' },
    ];
    expect(resolveLaunchConfig('API', custom, 'main.py', '/proj')?.name).toBe('API');
    expect(resolveLaunchConfig('', custom, 'main.py', '/proj')?.name).toBe('Worker');
    expect(resolveLaunchConfig('', [], 'Program.cs', '/proj')?.type).toBe('coreclr');
  });

  it('selects the right breakpoint glyph kind', () => {
    const base: Breakpoint = { id: '1', path: 'a.py', line: 10, enabled: true, verified: true, actualLine: 10 };
    expect(breakpointGlyphKind(base, true, true)).toBe('paused');
    expect(breakpointGlyphKind({ ...base, enabled: false }, false, true)).toBe('disabled');
    expect(breakpointGlyphKind({ ...base, verified: false }, false, true)).toBe('unverified');
    expect(breakpointGlyphKind({ ...base, verified: false }, false, false)).toBe('breakpoint');
    expect(breakpointGlyphKind({ ...base, condition: 'x > 1' }, false, true)).toBe('conditional');
  });

  it('formats stack frame locations relative to workspace', () => {
    expect(formatFrameLocation({ id: 1, name: 'main', path: 'D:\\proj\\src\\app.py', line: 14, column: 1 }, 'D:\\proj')).toBe('src/app.py:14');
    expect(formatFrameLocation({ id: 2, name: 'ext', path: '', module: 'asyncio', line: 99, column: 1 }, 'D:\\proj')).toBe('asyncio:99');
  });
});
