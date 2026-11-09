import { Service, type QuickOpenItem, type Query, type ReplaceResult, type TextResult } from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/search';
import { isDesktop } from './runtime';

export type { QuickOpenItem, Query, ReplaceResult, TextResult };

export async function refreshFileIndex(excludes: string[]): Promise<void> {
  if (isDesktop()) await Service.RefreshIndex(excludes);
}

export async function quickOpen(query: string, limit: number, excludes: string[]): Promise<QuickOpenItem[]> {
  return isDesktop() ? ((await Service.QuickOpen(query, limit, excludes)) ?? []) : [];
}

export const startSearch = (id: number, query: Query): Promise<void> => Service.Start(id, query);
export const cancelSearch = (): Promise<void> => Service.Cancel();
export const replaceInFiles = (query: Query, replacement: string, paths: string[]): Promise<ReplaceResult> => Service.ReplaceInFiles(query, replacement, paths);
export const replaceInText = (query: Query, replacement: string, text: string): Promise<TextResult> => Service.ReplaceInText(query, replacement, text);
