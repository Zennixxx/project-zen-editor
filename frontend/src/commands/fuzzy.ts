/** Scores `query` as a subsequence of `text`; higher is better, null means no match. */
export function fuzzyScore(query: string, text: string): number | null {
  const needle = query.toLowerCase();
  const haystack = text.toLowerCase();
  let score = 0;
  let from = 0;
  let previous = -2;
  for (const char of needle) {
    if (char === ' ') continue;
    const at = haystack.indexOf(char, from);
    if (at < 0) return null;
    if (at === previous + 1) score += 3;
    if (at === 0 || haystack[at - 1] === ' ') score += 2;
    previous = at;
    from = at + 1;
  }
  return score - haystack.length / 100;
}
