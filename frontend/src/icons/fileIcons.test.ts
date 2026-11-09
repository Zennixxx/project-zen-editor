import { describe, expect, it } from 'vitest';
import { fileIconName, folderIconName } from './fileIcons';
import type { IconManifest } from './types';

const manifest: IconManifest = {
  file: 'file',
  folder: 'folder',
  folderOpen: 'folder-open',
  dark: {
    extensions: { ts: 'typescript', 'd.ts': 'typescript-def', cs: 'csharp' },
    names: { 'package.json': 'nodejs' },
    folders: { src: 'folder-src' },
    foldersOpen: { src: 'folder-src-open' },
  },
  light: { extensions: { cs: 'csharp-light' }, names: {}, folders: { src: 'folder-src-light' }, foldersOpen: {} },
};

describe('file icons', () => {
  it('prefers exact names, then the longest extension', () => {
    expect(fileIconName('Package.JSON', manifest)).toBe('nodejs');
    expect(fileIconName('types.d.ts', manifest)).toBe('typescript-def');
    expect(fileIconName('a.b.ts', manifest)).toBe('typescript');
    expect(fileIconName('Program.CS', manifest)).toBe('csharp');
  });

  it('falls back to the generic file icon', () => {
    expect(fileIconName('LICENSE', manifest)).toBe('file');
  });

  it('uses open folder variants', () => {
    expect(folderIconName('src', false, manifest)).toBe('folder-src');
    expect(folderIconName('SRC', true, manifest)).toBe('folder-src-open');
    expect(folderIconName('other', true, manifest)).toBe('folder-open');
  });

  it('uses light variants and falls back to dark ones', () => {
    expect(fileIconName('a.cs', manifest, 'light')).toBe('csharp-light');
    expect(fileIconName('a.ts', manifest, 'light')).toBe('typescript');
    expect(folderIconName('src', false, manifest, 'light')).toBe('folder-src-light');
    expect(folderIconName('src', true, manifest, 'light')).toBe('folder-src-open');
  });
});
