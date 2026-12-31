// Reading SQL text for the harness: splitting a script into statements the
// way the mysql client does, and the words of a statement without its
// comments and strings.

/** Where a quoted text, identifier or comment that starts at i ends (the index after it), or i when none starts there. */
function skip(text, i) {
  const c = text[i];
  if (c === "'" || c === '"' || c === '`') {
    let j = i + 1;
    while (j < text.length) {
      if (text[j] === '\\' && c !== '`') j += 2;
      else if (text[j] === c) {
        if (text[j + 1] !== c) return j + 1;
        j += 2;
      } else j++;
    }
    return text.length;
  }
  // In MySQL "--" starts a comment only before a space (or the end of the line).
  if (c === '#' || (c === '-' && text[i + 1] === '-' && /\s|^$/.test(text[i + 2] ?? ''))) {
    const end = text.indexOf('\n', i);
    return end < 0 ? text.length : end;
  }
  // Optimizer hints and version comments are code, plain comments are not; both end the same way.
  if (c === '/' && text[i + 1] === '*') {
    const end = text.indexOf('*/', i + 2);
    return end < 0 ? text.length : end + 2;
  }
  return i;
}

/** The text with comments, and with `strings` also quoted text, replaced by a space. */
export function codeOnly(text, { strings = true } = {}) {
  let out = '';
  for (let i = 0; i < text.length; ) {
    const end = skip(text, i);
    if (end === i) out += text[i++];
    else {
      const part = text.slice(i, end);
      const quoted = /^['"]/.test(part);
      const keep = part[0] === '`' || /^\/\*[+!]/.test(part) || (quoted && !strings);
      out += keep ? part : quoted ? "''" : ' ';
      i = end;
    }
  }
  return out;
}

/** A script's statements as { sql, line }, without semicolons; parts with only comments are left out. */
export function splitSql(text) {
  const out = [];
  let start = 0;
  const push = (end) => {
    const part = text.slice(start, end);
    if (codeOnly(part, { strings: false }).trim()) {
      // The line of the first real word, after any comments above it.
      let at = 0;
      while (at < part.length) {
        if (/\s/.test(part[at])) at++;
        else if (/['"`]/.test(part[at]) || /^\/\*[+!]/.test(part.slice(at, at + 3))) break;
        else {
          const next = skip(part, at);
          if (next === at) break;
          at = next;
        }
      }
      out.push({ sql: part.slice(at).trim(), line: text.slice(0, start + at).split('\n').length });
    }
    start = end + 1;
  };
  for (let i = 0; i < text.length; ) {
    const end = skip(text, i);
    if (end !== i) i = end;
    else {
      if (text[i] === ';') push(i);
      i++;
    }
  }
  push(text.length);
  return out;
}

/** The first keyword of a statement, lower case. */
export const firstWord = (sql) => /^[\s(]*([a-z]+)/i.exec(codeOnly(sql))?.[1].toLowerCase() ?? '';

/** The start of a statement on one line, for labels and messages. */
export function short(sql, max = 90) {
  const one = codeOnly(sql, { strings: false }).replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
}
