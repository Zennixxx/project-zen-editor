import { Scope, Service } from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/settings';
import type { SettingsScope, SettingsSources } from '../theme/settings';
import { isDesktop } from './runtime';

const browserKey = (name: string) => `zen-browser-${name}`;

function browserRead(name: string): string {
  try {
    return localStorage.getItem(browserKey(name)) ?? '';
  } catch {
    return '';
  }
}

function browserWrite(name: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(browserKey(name));
    else localStorage.setItem(browserKey(name), value);
  } catch {
    // Storage can be unavailable in a regular browser; the UI still works for the session.
  }
}

export async function readSettings(): Promise<SettingsSources> {
  if (!isDesktop()) return { user: browserRead('settings-user'), workspace: browserRead('settings-workspace') };
  return Service.Read();
}

export async function writeSettings(scope: SettingsScope, text: string): Promise<void> {
  if (!isDesktop()) return browserWrite(`settings-${scope}`, text);
  await Service.Write(scope === 'user' ? Scope.ScopeUser : Scope.ScopeWorkspace, text);
}

export async function openUserSettings(): Promise<void> {
  if (isDesktop()) await Service.OpenUserSettings();
}

export async function loadLayout(): Promise<string> {
  if (!isDesktop()) return browserRead('layout');
  return Service.LoadLayout();
}

export async function saveLayout(layout: string): Promise<void> {
  if (!isDesktop()) return browserWrite('layout', layout);
  await Service.SaveLayout(layout);
}

export async function clearLayout(): Promise<void> {
  if (!isDesktop()) return browserWrite('layout', null);
  await Service.ClearLayout();
}

export interface ImportedTheme {
  id: string;
  name: string;
  type: 'dark' | 'light' | string;
  raw: string;
}

export interface SettingsPaths {
  user: string;
  workspace: string;
}

export async function readSettingsSchema(): Promise<string> {
  if (!isDesktop()) return '';
  return Service.Schema();
}

export async function settingsPaths(): Promise<SettingsPaths> {
  if (!isDesktop()) return { user: '', workspace: '' };
  return Service.SettingsPaths();
}

export async function readKeybindings(): Promise<string> {
  if (!isDesktop()) return browserRead('keybindings') || '[]\n';
  return Service.ReadKeybindings();
}

export async function writeKeybindings(text: string): Promise<void> {
  if (!isDesktop()) return browserWrite('keybindings', text);
  await Service.WriteKeybindings(text);
}

export async function listThemes(): Promise<ImportedTheme[]> {
  if (!isDesktop()) {
    try {
      const raw = browserRead('themes');
      return raw ? (JSON.parse(raw) as ImportedTheme[]) : [];
    } catch {
      return [];
    }
  }
  return (await Service.ListThemes()) ?? [];
}

export async function importTheme(path: string): Promise<ImportedTheme> {
  if (!isDesktop()) throw new Error('Theme import from path requires desktop mode');
  return Service.ImportTheme(path);
}

export async function pickAndImportTheme(): Promise<ImportedTheme | null> {
  if (!isDesktop()) return null;
  return Service.PickAndImportTheme();
}

export async function deleteTheme(id: string): Promise<void> {
  if (!isDesktop()) {
    const list = (await listThemes()).filter((t) => t.id !== id);
    browserWrite('themes', JSON.stringify(list));
    return;
  }
  await Service.DeleteTheme(id);
}
