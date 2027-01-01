import { StringStream } from '@codemirror/language';
import { describe, expect, it } from 'vitest';

import { cParser, javaParser, protoParser, type CState } from './CodeEditor';

/** The lines' tokens as `[text, style]`, without spaces. */
function tokens(code: string, parser = cParser): [string, string | null][] {
  const state: CState = parser.startState!(2);
  const out: [string, string | null][] = [];
  for (const line of code.split('\n')) {
    const stream = new StringStream(line, 2, 2);
    while (!stream.eol()) {
      stream.start = stream.pos;
      const style = parser.token(stream, state);
      const text = stream.current();
      if (text.trim()) out.push([text, style]);
    }
  }
  return out;
}

describe('the C and C++ highlighter', () => {
  it('colours a preprocessor line, a header name, types, keywords and calls', () => {
    expect(tokens('#include <stdio.h>\nint main(void) { return puts("hi"); }')).toEqual([
      ['#include', 'meta'],
      ['<stdio.h>', 'string'],
      ['int', 'typeName'],
      ['main', 'variableName.function'],
      ['(', 'punctuation'],
      ['void', 'typeName'],
      [')', 'punctuation'],
      ['{', 'punctuation'],
      ['return', 'keyword'],
      ['puts', 'variableName.function'],
      ['(', 'punctuation'],
      ['"hi"', 'string'],
      [')', 'punctuation'],
      [';', 'punctuation'],
      ['}', 'punctuation'],
    ]);
  });

  it('keeps a block comment open across lines, and a // comment to the end of its line', () => {
    expect(tokens('/* one\n   two */ x = 0x1F; // done')).toEqual([
      ['/* one', 'comment'],
      ['   two */', 'comment'],
      ['x', 'variableName'],
      ['=', 'operator'],
      ['0x1F', 'number'],
      [';', 'punctuation'],
      ['// done', 'comment'],
    ]);
  });

  it('knows C++ keywords and class names, and that < is an operator outside #include', () => {
    const got = tokens('template <typename T> class Stack { std::vector<T> items_; };');
    expect(got.filter(([, style]) => style === 'keyword').map(([text]) => text)).toEqual([
      'template',
      'typename',
      'class',
    ]);
    expect(got).toContainEqual(['Stack', 'typeName']);
    expect(got).toContainEqual(['<', 'operator']);
  });

  it('indents by the braces that are open', () => {
    const state: CState = cParser.startState!(2);
    const stream = new StringStream('void f() { if (x) {', 2, 2);
    while (!stream.eol()) {
      stream.start = stream.pos;
      cParser.token(stream, state);
    }
    const context = { unit: 2 } as Parameters<NonNullable<typeof cParser.indent>>[2];
    expect(cParser.indent!(state, '', context)).toBe(4);
    expect(cParser.indent!(state, '}', context)).toBe(2);
  });
});

describe('the Java highlighter', () => {
  it('colours annotations, keywords, types and calls', () => {
    expect(tokens('@GetMapping("/a") sealed int size(Job j) { return 1; }', javaParser)).toEqual([
      ['@GetMapping', 'meta'],
      ['(', 'punctuation'],
      ['"/a"', 'string'],
      [')', 'punctuation'],
      ['sealed', 'keyword'],
      ['int', 'typeName'],
      ['size', 'variableName.function'],
      ['(', 'punctuation'],
      ['Job', 'typeName'],
      ['j', 'variableName'],
      [')', 'punctuation'],
      ['{', 'punctuation'],
      ['return', 'keyword'],
      ['1', 'number'],
      [';', 'punctuation'],
      ['}', 'punctuation'],
    ]);
  });

  it('keeps a text block open across lines', () => {
    expect(tokens('var s = """\n  {"a": 1}\n  """;', javaParser)).toEqual([
      ['var', 'typeName'],
      ['s', 'variableName'],
      ['=', 'operator'],
      ['"""', 'string'],
      ['  {"a": 1}', 'string'],
      ['  """', 'string'],
      [';', 'punctuation'],
    ]);
  });
});

describe('the Protocol Buffers highlighter', () => {
  it('colours keywords, types, numbers and comments', () => {
    expect(tokens('message Order { repeated string tags = 3; // new', protoParser)).toEqual([
      ['message', 'keyword'],
      ['Order', 'typeName'],
      ['{', 'punctuation'],
      ['repeated', 'keyword'],
      ['string', 'typeName'],
      ['tags', 'variableName'],
      ['=', 'operator'],
      ['3', 'number'],
      [';', 'punctuation'],
      ['// new', 'comment'],
    ]);
    expect(tokens('rpc Watch (Req) returns (stream Res);', protoParser).slice(0, 2)).toEqual([
      ['rpc', 'keyword'],
      ['Watch', 'variableName.function'],
    ]);
  });
});
