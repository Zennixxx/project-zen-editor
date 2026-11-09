import { describe, expect, it } from 'vitest';
import { evaluateWhen } from './when';

describe('evaluateWhen', () => {
  const context = { editorFocus: true, terminalFocus: false, zone: 'panel', count: 2 };

  it.each([
    [undefined, true],
    ['', true],
    ['editorFocus', true],
    ['terminalFocus', false],
    ['missingKey', false],
    ['!terminalFocus', true],
    ['!editorFocus', false],
    ['editorFocus && !terminalFocus', true],
    ['editorFocus && terminalFocus', false],
    ['terminalFocus || editorFocus', true],
    ['terminalFocus && editorFocus || editorFocus', true],
    ["zone == 'panel'", true],
    ["zone != 'panel'", false],
    ['zone == panel', true],
    ['count == 2', true],
  ])('%s -> %s', (expression, expected) => {
    expect(evaluateWhen(expression, context)).toBe(expected);
  });
});
