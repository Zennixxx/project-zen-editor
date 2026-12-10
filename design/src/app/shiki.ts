import { createHighlighter, type BundledLanguage, type SpecialLanguage, type ThemedToken } from 'shiki';
import type { ZenTextMateTheme } from '../theme/shikiTheme';

type Highlighter = Awaited<ReturnType<typeof createHighlighter>>;

interface Current {
  key: string;
  highlighter: Promise<Highlighter>;
}

const loadedLangs = new Set<BundledLanguage | SpecialLanguage>();
let current: Current | null = null;

// Shiki caches themes by name, so a changed theme gets a fresh highlighter and the old one is disposed.
function highlighterFor(theme: ZenTextMateTheme): Current {
  const key = JSON.stringify(theme);
  if (current?.key === key) return current;

  const previous = current;
  const next: Current = {
    key,
    highlighter: createHighlighter({ themes: [theme], langs: [...loadedLangs] }),
  };
  current = next;
  previous?.highlighter.then((h) => h.dispose());
  return next;
}

/** Resolves to `null` when a newer theme superseded this request, so callers can drop the stale result. */
export async function tokenize(code: string, lang: BundledLanguage | SpecialLanguage, theme: ZenTextMateTheme): Promise<ThemedToken[][] | null> {
  const snapshot = highlighterFor(theme);
  try {
    const highlighter = await snapshot.highlighter;
    await highlighter.loadLanguage(lang);
    loadedLangs.add(lang);
    if (current !== snapshot) return null;
    return highlighter.codeToTokens(code, { lang, theme: theme.name }).tokens;
  } catch (error) {
    // The highlighter was disposed because a newer theme replaced it mid-flight.
    if (current !== snapshot) return null;
    throw error;
  }
}
