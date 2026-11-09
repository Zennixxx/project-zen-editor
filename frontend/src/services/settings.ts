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
