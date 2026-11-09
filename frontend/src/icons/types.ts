export interface IconSection {
  extensions: Record<string, string>;
  names: Record<string, string>;
  folders: Record<string, string>;
  foldersOpen: Record<string, string>;
}

export interface IconManifest {
  file: string;
  folder: string;
  folderOpen: string;
  dark: IconSection;
  light: IconSection;
}
