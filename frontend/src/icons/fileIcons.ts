import { ICON_MANIFEST } from './generated';
import type { IconManifest, IconSection } from './types';

export type IconVariant = 'dark' | 'light';

/** Longest dotted suffix first, so `d.ts` wins over `ts`. */
function extensionIcon(name: string, section: IconSection): string | undefined {
  for (let dot = name.indexOf('.'); dot >= 0; dot = name.indexOf('.', dot + 1)) {
    const icon = section.extensions[name.slice(dot + 1)];
    if (icon) return icon;
  }
  return undefined;
}

export function fileIconName(fileName: string, manifest: IconManifest = ICON_MANIFEST, variant: IconVariant = 'dark'): string {
  const name = fileName.toLowerCase();
  const section = manifest[variant];
  return section.names[name] ?? extensionIcon(name, section) ?? (variant === 'light' ? fileIconName(fileName, manifest, 'dark') : manifest.file);
}

export function folderIconName(folderName: string, open: boolean, manifest: IconManifest = ICON_MANIFEST, variant: IconVariant = 'dark'): string {
  const name = folderName.toLowerCase();
  const section = manifest[variant];
  const icon = open ? section.foldersOpen[name] : section.folders[name];
  if (icon) return icon;
  if (variant === 'light') return folderIconName(folderName, open, manifest, 'dark');
  return open ? manifest.folderOpen : manifest.folder;
}

const url = (icon: string) => `/material-icons/${icon}.svg`;

export const fileIconUrl = (name: string): string => url(fileIconName(name));
export const folderIconUrl = (name: string, open: boolean): string => url(folderIconName(name, open));
