import { indentUnit, StreamLanguage, type StreamParser } from '@codemirror/language';
import { EditorState, type Extension } from '@codemirror/state';

/** A small highlighter for Go, in the style of the editor's C one (CodeEditor.tsx). */

const KEYWORDS = new Set(
  (
    'break case chan const continue default defer else fallthrough for func go goto if import ' +
    'interface map package range return select struct switch type var'
  ).split(' '),
);
const TYPES = new Set(
  (
    'any bool byte comparable complex64 complex128 error float32 float64 int int8 int16 int32 int64 ' +
    'rune string uint uint8 uint16 uint32 uint64 uintptr'
  ).split(' '),
);
const CONSTANTS = new Set(['true', 'false', 'nil', 'iota']);

export interface GoState {
  /** Inside a block comment or a raw string, which go on across lines. */
  inside: 'comment' | 'raw' | null;
  depth: number;
}

export const goParser: StreamParser<GoState> = {
  name: 'go',
  startState: () => ({ inside: null, depth: 0 }),
  token(stream, state) {
    if (state.inside) {
      const end = state.inside === 'comment' ? '*/' : '`';
      const style = state.inside === 'comment' ? 'comment' : 'string';
      if (stream.skipTo(end)) {
        stream.match(end);
        state.inside = null;
      } else stream.skipToEnd();
      return style;
    }
    if (stream.eatSpace()) return null;
    if (stream.match('//')) {
      stream.skipToEnd();
      return 'comment';
    }
    for (const [open, inside, style] of [
      ['/*', 'comment', 'comment'],
      ['`', 'raw', 'string'],
    ] as const) {
      if (!stream.match(open)) continue;
      const end = inside === 'comment' ? '*/' : '`';
      if (stream.skipTo(end)) stream.match(end);
      else {
        stream.skipToEnd();
        state.inside = inside;
      }
      return style;
    }
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/)) return 'string';
    if (stream.match(/^'(?:[^'\\]|\\.)*'?/)) return 'string';
    if (stream.match(/^(?:0[xXbBoO][\da-fA-F_]+|\d[\d_]*(?:\.\d*)?(?:[eE][+-]?\d+)?)i?/))
      return 'number';
    const word = stream.match(/^[\p{L}_][\p{L}\p{N}_]*/u) as RegExpMatchArray | null;
    if (word) {
      const w = word[0];
      if (KEYWORDS.has(w)) return 'keyword';
      if (TYPES.has(w)) return 'typeName';
      if (CONSTANTS.has(w)) return 'atom';
      if (stream.match(/^\(/, false)) return 'variableName.function';
      return 'variableName';
    }
    const ch = stream.next();
    if (ch && '{(['.includes(ch)) state.depth++;
    else if (ch && '})]'.includes(ch)) state.depth = Math.max(0, state.depth - 1);
    return ch && '+-*/%=<>!&|^~:'.includes(ch) ? 'operator' : 'punctuation';
  },
  indent(state, textAfter, context) {
    if (state.inside) return null;
    const closing = /^\s*[})\]]/.test(textAfter) ? 1 : 0;
    // A case label stands under its switch, as gofmt writes it.
    const label = /^\s*(?:case\b.*|default\s*):/.test(textAfter) ? 1 : 0;
    return Math.max(0, state.depth - closing - label) * context.unit;
  },
  languageData: {
    commentTokens: { line: '//', block: { open: '/*', close: '*/' } },
    indentOnInput: /^\s*(?:[})\]]|case\b.*:|default\s*:)$/,
  },
};

/** Go code is indented with tabs (gofmt); one is as wide as four spaces here. */
export const go = (): Extension => [
  StreamLanguage.define(goParser),
  indentUnit.of('\t'),
  EditorState.tabSize.of(4),
];
