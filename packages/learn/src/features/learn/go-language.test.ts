import { StringStream } from '@codemirror/language';
import { describe, expect, it } from 'vitest';

import { goParser, type GoState } from './goLanguage';

/** The lines' tokens as `[text, style]`, without spaces, and the state after them. */
function read(code: string) {
  const state: GoState = goParser.startState!(4);
  const tokens: [string, string | null][] = [];
  for (const line of code.split('\n')) {
    const stream = new StringStream(line, 4, 4);
    while (!stream.eol()) {
      stream.start = stream.pos;
      const style = goParser.token(stream, state);
      const text = stream.current();
      if (text.trim()) tokens.push([text, style]);
    }
  }
  return { tokens, state };
}

describe('the Go highlighter', () => {
  it('colours keywords, types, calls, constants, runes and comments', () => {
    const { tokens } = read("func f(n int) error { return g(nil, 'é', 0x1F) } // done");
    expect(tokens.filter(([, style]) => style !== 'punctuation')).toEqual([
      ['func', 'keyword'],
      ['f', 'variableName.function'],
      ['n', 'variableName'],
      ['int', 'typeName'],
      ['error', 'typeName'],
      ['return', 'keyword'],
      ['g', 'variableName.function'],
      ['nil', 'atom'],
      ["'é'", 'string'],
      ['0x1F', 'number'],
      ['// done', 'comment'],
    ]);
  });

  it('keeps raw strings and block comments open across lines', () => {
    expect(read('x := `one "\n two` + y /* a\n b */ z').tokens).toEqual([
      ['x', 'variableName'],
      [':', 'operator'],
      ['=', 'operator'],
      ['`one "', 'string'],
      [' two`', 'string'],
      ['+', 'operator'],
      ['y', 'variableName'],
      ['/* a', 'comment'],
      [' b */', 'comment'],
      ['z', 'variableName'],
    ]);
  });

  it('indents by the open brackets, with a case under its switch', () => {
    const { state } = read('func f() {\n\tswitch x {');
    const context = { unit: 4 } as Parameters<NonNullable<typeof goParser.indent>>[2];
    expect(goParser.indent!(state, 'y()', context)).toBe(8);
    expect(goParser.indent!(state, 'case 1:', context)).toBe(4);
    expect(goParser.indent!(state, '}', context)).toBe(4);
  });
});
