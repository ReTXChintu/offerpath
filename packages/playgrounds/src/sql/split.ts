/**
 * Splits a SQL script into single statements. Knows 'strings', "identifiers",
 * $tag$ dollar quotes $tag$, -- comments and /* comments *\/. Statements come
 * back without the trailing semicolon; comment-only parts are dropped.
 * (From the SQL playground's engine/sqlsplit.js.)
 */
export function splitSql(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  let i = 0;
  const n = text.length;
  const push = (part: string) => {
    const trimmed = part.trim();
    if (trimmed && stripComments(trimmed).trim()) out.push(trimmed);
  };
  while (i < n) {
    const c = text[i];
    const next = text[i + 1];
    if (c === '-' && next === '-') {
      const end = text.indexOf('\n', i);
      i = end === -1 ? n : end + 1;
    } else if (c === '/' && next === '*') {
      let depth = 1;
      i += 2;
      while (i < n && depth > 0) {
        if (text[i] === '/' && text[i + 1] === '*') {
          depth++;
          i += 2;
        } else if (text[i] === '*' && text[i + 1] === '/') {
          depth--;
          i += 2;
        } else i++;
      }
    } else if (c === "'" || c === '"') {
      i++;
      while (i < n) {
        if (text[i] === c) {
          if (text[i + 1] === c) {
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
    } else if (c === '$') {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(text.slice(i));
      if (m && !/[A-Za-z0-9_]/.test(text[i - 1] ?? '')) {
        const tag = m[0];
        const end = text.indexOf(tag, i + tag.length);
        i = end === -1 ? n : end + tag.length;
      } else i++;
    } else if (c === ';') {
      push(text.slice(start, i));
      i++;
      start = i;
    } else i++;
  }
  push(text.slice(start));
  return out;
}

/** Removes comments (outside strings) so the first keyword can be read. */
export function stripComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ');
}

export function firstWord(statement: string): string {
  const m = /^[\s(]*([A-Za-z]+)/.exec(stripComments(statement));
  return m ? m[1]!.toLowerCase() : '';
}

/** Statements that are not safe inside "BEGIN READ ONLY … ROLLBACK". */
const UNSAFE_IN_READONLY = new Set([
  'begin',
  'start',
  'commit',
  'end',
  'rollback',
  'abort',
  'savepoint',
  'release',
  'prepare',
  'set',
  'reset',
  'discard',
  'vacuum',
  'checkpoint',
  'load',
  'do',
  'call',
]);

export function isReadOnlyScript(statements: string[]): boolean {
  return statements.every((s) => !UNSAFE_IN_READONLY.has(firstWord(s)));
}
