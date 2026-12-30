import { indentWithTab } from '@codemirror/commands';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { PostgreSQL, sql } from '@codemirror/lang-sql';
import { StreamLanguage, type StreamParser } from '@codemirror/language';
import { Compartment, EditorState, Prec, type Extension } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, keymap } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { useEffect, useRef } from 'react';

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

function languageFor(lang: string | undefined): Extension {
  switch (lang) {
    case 'sql':
      return sql({ dialect: PostgreSQL, upperCaseKeywords: true });
    case 'graphql':
      return StreamLanguage.define(graphqlParser);
    case 'html':
      return html();
    case 'css':
      return css();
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
