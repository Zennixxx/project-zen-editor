import { create } from 'zustand';
import { openFile } from '../editor/editors';
import { extractFallbackSymbols } from './fallbackSymbols';
import type { OutlineSymbol } from './symbols';

export type LspSymbolProvider = (path: string) => Promise<OutlineSymbol[] | null>;

interface OutlineState {
  symbolsByPath: Record<string, OutlineSymbol[]>;
  loading: boolean;
}

export const useOutline = create<OutlineState>(() => ({
  symbolsByPath: {},
  loading: false,
}));

let lspProvider: LspSymbolProvider | null = null;

export function setLspSymbolProvider(fn: LspSymbolProvider | null): void {
  lspProvider = fn;
}

export async function refreshOutline(path: string, text: string, languageId?: string): Promise<OutlineSymbol[]> {
  if (!path) return [];

  useOutline.setState({ loading: true });
  try {
    if (lspProvider) {
      try {
        const lspSymbols = await lspProvider(path);
        if (lspSymbols && lspSymbols.length > 0) {
          useOutline.setState((state) => ({
            symbolsByPath: { ...state.symbolsByPath, [path]: lspSymbols },
            loading: false,
          }));
          return lspSymbols;
        }
      } catch (err) {
        console.warn('LSP symbol provider failed, using fallback:', err);
      }
    }

    const fallback = extractFallbackSymbols(path, text, languageId);
    useOutline.setState((state) => ({
      symbolsByPath: { ...state.symbolsByPath, [path]: fallback },
      loading: false,
    }));
    return fallback;
  } catch (error) {
    console.error('refreshOutline error:', error);
    useOutline.setState({ loading: false });
    return [];
  }
}

export async function jumpToSymbol(path: string, symbol: OutlineSymbol): Promise<void> {
  await openFile(path, {
    position: {
      line: symbol.selectionRange.startLine,
      column: symbol.selectionRange.startColumn,
      length: 0,
    },
  });
}
