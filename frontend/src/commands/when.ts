export type ContextValue = boolean | string | number | undefined;
export type Context = Record<string, ContextValue>;

function unquote(text: string): string {
  return text.trim().replace(/^'(.*)'$/, '$1');
}

function evaluateTerm(term: string, context: Context): boolean {
  const text = term.trim();
  const comparison = /^(.+?)\s*(==|!=)\s*(.+)$/.exec(text);
  if (comparison) {
    const [, key = '', operator, expected = ''] = comparison;
    const equal = String(context[key.trim()]) === unquote(expected);
    return operator === '==' ? equal : !equal;
  }
  return text.startsWith('!') ? !context[text.slice(1).trim()] : Boolean(context[text]);
}

/** Evaluates a when-clause: `a && !b || c == 'x'`. `&&` binds tighter than `||`; an empty clause is true. */
export function evaluateWhen(expression: string | undefined, context: Context): boolean {
  if (!expression?.trim()) return true;
  return expression.split('||').some((alternative) => alternative.split('&&').every((term) => evaluateTerm(term, context)));
}
