import { indentWithTab } from '@codemirror/commands';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { MySQL, PostgreSQL, sql } from '@codemirror/lang-sql';
import { StreamLanguage, type StreamParser } from '@codemirror/language';
import { Compartment, EditorState, Prec, type Extension } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, keymap } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { useEffect, useRef } from 'react';

import { go } from './goLanguage';

/**
 * The step editor: CodeMirror 6 with One Dark, as the playgrounds had it.
 * Ctrl+Enter (Cmd+Enter) checks now; the page runs checks by itself too.
 */

// A small GraphQL highlighter (from the GraphQL playground's editor).
const GRAPHQL_KEYWORDS = new Set([
  'query',
  'mutation',
  'subscription',
  'fragment',
  'on',
  'type',
  'input',
  'enum',
  'interface',
  'union',
  'scalar',
  'schema',
  'extend',
  'implements',
  'directive',
  'repeatable',
  'true',
  'false',
  'null',
]);

const graphqlParser: StreamParser<{ inBlockString: boolean }> = {
  name: 'graphql',
  startState: () => ({ inBlockString: false }),
  token(stream, state) {
    if (state.inBlockString) {
      if (stream.skipTo('"""')) {
        stream.match('"""');
        state.inBlockString = false;
      } else stream.skipToEnd();
      return 'string';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('#')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match('"""')) {
      state.inBlockString = true;
      return 'string';
    }
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/)) return 'string';
    if (stream.match(/^\$[A-Za-z_]\w*/)) return 'variableName.special';
    if (stream.match(/^@[A-Za-z_]\w*/)) return 'meta';
    if (stream.match(/^-?\d+(\.\d+)?([eE][+-]?\d+)?/)) return 'number';
    if (stream.match('...')) return 'operator';
    const word = stream.match(/^[A-Za-z_]\w*/) as RegExpMatchArray | null;
    if (word) {
      const w = word[0];
      if (GRAPHQL_KEYWORDS.has(w)) return 'keyword';
      if (/^[A-Z]/.test(w)) return 'typeName';
      if (stream.match(/^\s*:/, false)) return 'propertyName';
      return 'variableName';
    }
    if (stream.match(/^[!]/)) return 'operator';
    stream.next();
    return 'punctuation';
  },
  languageData: { commentTokens: { line: '#' } },
};

// A small C and C++ highlighter (the C and C++ plugins): comments, strings,
// numbers, preprocessor lines, keywords and types. It also counts braces, so
// Enter indents the next line.
const C_KEYWORDS = new Set(
  (
    'alignas alignof auto break case catch class const const_cast consteval constexpr constinit ' +
    'continue co_await co_return co_yield decltype default delete do dynamic_cast else enum explicit ' +
    'export extern false final for friend goto if inline mutable namespace new noexcept nullptr ' +
    'operator override private protected public register reinterpret_cast requires restrict return ' +
    'sizeof static static_assert static_cast struct switch template this thread_local throw true try ' +
    'typedef typeid typename union using virtual volatile while concept NULL'
  ).split(' '),
);
const C_TYPES = new Set(
  (
    'bool char char8_t char16_t char32_t double float int long short signed unsigned void wchar_t ' +
    'size_t ssize_t ptrdiff_t intptr_t uintptr_t int8_t int16_t int32_t int64_t uint8_t uint16_t ' +
    'uint32_t uint64_t FILE'
  ).split(' '),
);

// Java (the Java plugin) has the same comments, strings, numbers and braces, plus
// annotations and text blocks, and no preprocessor.
const JAVA_KEYWORDS = new Set(
  (
    'abstract assert break case catch class const continue default do else enum extends false final ' +
    'finally for goto if implements import instanceof interface native new null package ' +
    'permits private protected public record return sealed static strictfp super switch synchronized ' +
    'this throw throws transient true try volatile when while yield'
  ).split(' '),
);
const JAVA_TYPES = new Set('boolean byte char double float int long short var void'.split(' '));

// Protocol Buffers (the gRPC plugin): the same comments, strings, numbers and braces.
const PROTO_KEYWORDS = new Set(
  (
    'enum extend extensions false import map max message oneof option optional package public repeated ' +
    'reserved returns rpc service stream syntax to true weak'
  ).split(' '),
);
const PROTO_TYPES = new Set(
  (
    'bool bytes double fixed32 fixed64 float int32 int64 sfixed32 sfixed64 sint32 sint64 string ' +
    'uint32 uint64'
  ).split(' '),
);

export interface CState {
  inComment: boolean;
  /** Inside a Java text block, which runs over several lines. */
  inText: boolean;
  /** Right after `#include`: `<vector>` is a header name, not two operators. */
  afterInclude: boolean;
  depth: number;
}

const cLike = (
  name: 'c' | 'java' | 'proto',
  keywords: Set<string>,
  types: Set<string>,
): StreamParser<CState> => ({
  name,
  startState: () => ({ inComment: false, inText: false, afterInclude: false, depth: 0 }),
  token(stream, state) {
    if (state.inText || (name === 'java' && stream.match('"""'))) {
      state.inText = !stream.skipTo('"""');
      if (state.inText) stream.skipToEnd();
      else stream.match('"""');
      return 'string';
    }
    if (state.inComment) {
      if (stream.skipTo('*/')) {
        stream.match('*/');
        state.inComment = false;
      } else stream.skipToEnd();
      return 'comment';
    }
    if (stream.sol()) state.afterInclude = false;
    if (stream.eatSpace()) return null;
    if (stream.match('//')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match('/*')) {
      if (stream.skipTo('*/')) stream.match('*/');
      else {
        stream.skipToEnd();
        state.inComment = true;
      }
      return 'comment';
    }
    if (name === 'java' && stream.match(/^@(?!interface\b)[A-Za-z_][\w.]*/)) return 'meta';
    if (name === 'c' && stream.string.slice(0, stream.pos).trim() === '') {
      const directive = stream.match(/^#\s*[A-Za-z_]+/) as RegExpMatchArray | null;
      if (directive) {
        state.afterInclude = /include/.test(directive[0]);
        return 'meta';
      }
    }
    if (state.afterInclude && stream.match(/^<[^>\n]*>/)) {
      state.afterInclude = false;
      return 'string';
    }
    if (stream.match(/^(?:u8|[uUL])?R?"(?:[^"\\]|\\.)*"?/)) return 'string';
    if (stream.match(/^'(?:[^'\\]|\\.)*'?/)) return 'string';
    if (stream.match(/^(?:0[xXbB][\da-fA-F']+|\d[\d']*(?:\.\d*)?(?:[eE][+-]?\d+)?)[uUlLfFzZ]*/))
      return 'number';
    const word = stream.match(/^[A-Za-z_]\w*/) as RegExpMatchArray | null;
    if (word) {
      const w = word[0];
      if (keywords.has(w)) return 'keyword';
      if (types.has(w)) return 'typeName';
      if (stream.match(/^\s*\(/, false)) return 'variableName.function';
      if (/^[A-Z][a-z]/.test(w)) return 'typeName';
      return 'variableName';
    }
    const ch = stream.next();
    if (ch === '{') state.depth++;
    else if (ch === '}') state.depth = Math.max(0, state.depth - 1);
    return ch && '+-*/%=<>!&|^~?:'.includes(ch) ? 'operator' : 'punctuation';
  },
  indent(state, textAfter, context) {
    if (state.inComment) return null;
    const closing = /^\s*\}/.test(textAfter) ? 1 : 0;
    return Math.max(0, state.depth - closing) * context.unit;
  },
  languageData: {
    commentTokens: { line: '//', block: { open: '/*', close: '*/' } },
    indentOnInput: /^\s*\}$/,
  },
});

export const cParser = cLike('c', C_KEYWORDS, C_TYPES);
export const javaParser = cLike('java', JAVA_KEYWORDS, JAVA_TYPES);
export const protoParser = cLike('proto', PROTO_KEYWORDS, PROTO_TYPES);

function languageFor(lang: string | undefined): Extension {
  switch (lang) {
    case 'sql':
      return sql({ dialect: PostgreSQL, upperCaseKeywords: true });
    case 'mysql':
      return sql({ dialect: MySQL, upperCaseKeywords: true });
    case 'graphql':
      return StreamLanguage.define(graphqlParser);
    case 'html':
    case 'vue':
      // A .vue file is HTML with a TypeScript block, which html() knows by lang="ts".
      return html();
    case 'css':
      return css();
    case 'c':
    case 'cpp':
    case 'c++':
      return StreamLanguage.define(cParser);
    case 'java':
      return StreamLanguage.define(javaParser);
    case 'go':
      return go();
    case 'proto':
      return StreamLanguage.define(protoParser);
    case 'javascript':
    case 'js':
    case 'jsx':
    case 'typescript':
    case 'ts':
    case 'tsx':
      return javascript({
        typescript: lang === 'typescript' || lang === 'ts' || lang === 'tsx',
        jsx: lang === 'jsx' || lang === 'tsx',
      });
    default:
      return [];
  }
}

const frame = EditorView.theme(
  {
    '&': { fontSize: '13.5px', height: '100%', backgroundColor: '#0f131b' },
    '.cm-scroller': {
      fontFamily: 'var(--font-code)',
      lineHeight: '1.7',
      fontVariantLigatures: 'none',
    },
    '.cm-gutters': { backgroundColor: '#0f131b', border: 'none' },
    '&.cm-focused': { outline: 'none' },
  },
  { dark: true },
);

export function CodeEditor({
  value,
  lang,
  onChange,
  onCheck,
  label,
  readOnly = false,
}: {
  value: string;
  lang?: string;
  onChange: (code: string) => void;
  /** Ctrl+Enter. */
  onCheck?: () => void;
  label: string;
  readOnly?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const handlers = useRef({ onChange, onCheck });
  handlers.current = { onChange, onCheck };
  const langSlot = useRef(new Compartment());
  const readOnlySlot = useRef(new Compartment());

  useEffect(() => {
    if (!host.current) return;
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          Prec.highest(
            keymap.of([
              {
                key: 'Mod-Enter',
                run: () => {
                  handlers.current.onCheck?.();
                  return true;
                },
              },
            ]),
          ),
          basicSetup,
          keymap.of([indentWithTab]),
          oneDark,
          frame,
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': label }),
          langSlot.current.of(languageFor(lang)),
          readOnlySlot.current.of(EditorState.readOnly.of(readOnly)),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) handlers.current.onChange(u.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
    // The editor is created once per mount; value/lang changes go through the effects below.
  }, []);

  // Outside changes (Reset, Show solution) replace the text.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const current = v.state.doc.toString();
    if (current !== value) v.dispatch({ changes: { from: 0, to: current.length, insert: value } });
  }, [value]);

  useEffect(() => {
    view.current?.dispatch({ effects: langSlot.current.reconfigure(languageFor(lang)) });
  }, [lang]);

  useEffect(() => {
    view.current?.dispatch({
      effects: readOnlySlot.current.reconfigure(EditorState.readOnly.of(readOnly)),
    });
  }, [readOnly]);

  return <div ref={host} className="lp-editor" data-testid="code-editor" />;
}
