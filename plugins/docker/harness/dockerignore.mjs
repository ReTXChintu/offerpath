// .dockerignore matching, as Docker's build context does it (moby/patternmatcher):
//   - one pattern per line; blank lines and lines starting with # are skipped;
//   - patterns are cleaned (leading / and ./ and a trailing / are dropped);
//   - * matches anything but /, ? one character but /, [a-z] a class, \ escapes;
//   - ** matches any number of folders, zero included;
//   - a pattern that matches a folder excludes everything under it;
//   - ! makes an exception; the LAST pattern that matches a path decides.

function toRegex(pattern) {
  let re = '^';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*') {
      if (pattern[i + 1] === '*') {
        i++;
        // "**/" at the start or in the middle: zero or more folders.
        if (pattern[i + 1] === '/') {
          i++;
          re += '(?:.*/)?';
        } else re += '.*';
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if (c === '[') {
      const end = pattern.indexOf(']', i + 1);
      if (end < 0) re += '\\[';
      else {
        let cls = pattern.slice(i + 1, end);
        if (cls.startsWith('!')) cls = '^' + cls.slice(1);
        re += `[${cls.replace(/\\/g, '\\\\')}]`;
        i = end;
      }
    } else if (c === '\\' && i + 1 < pattern.length) {
      re += pattern[++i].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    } else re += c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  }
  return new RegExp(re + '$');
}

function clean(p) {
  let s = p.trim().replace(/\/+/g, '/');
  while (s.startsWith('./')) s = s.slice(2);
  s = s.replace(/^\/+/, '').replace(/\/+$/, '');
  // a/./b and a/b/../c, as filepath.Clean.
  const parts = [];
  for (const part of s.split('/')) {
    if (part === '.' || part === '') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/') || '.';
}

/** The patterns of a .dockerignore, with their line numbers. */
export function parseDockerignore(text, { lineOffset = 0 } = {}) {
  const patterns = [];
  String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .forEach((raw, i) => {
      const t = raw.trim();
      if (!t || t.startsWith('#')) return;
      const exclusion = t.startsWith('!');
      const body = clean(exclusion ? t.slice(1) : t);
      patterns.push({ text: t, pattern: body, exclusion, line: i + 1 + lineOffset, re: toRegex(body) });
    });
  return patterns;
}

/**
 * A matcher for one .dockerignore: `ignored(path)` is true when the file is
 * left out of the build context; `why(path)` names the pattern that decided.
 */
export function dockerignore(text, opts) {
  const patterns = parseDockerignore(text, opts);
  const decide = (file) => {
    const path = clean(file);
    const parents = [];
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) parents.push(parts.slice(0, i).join('/'));
    let ignored = false;
    let by = null;
    for (const p of patterns) {
      const hit = p.re.test(path) || parents.some((d) => p.re.test(d));
      if (hit) {
        ignored = !p.exclusion;
        by = p;
      }
    }
    return { ignored, by };
  };
  return {
    patterns,
    ignored: (file) => decide(file).ignored,
    why: (file) => decide(file).by,
    /** The files of `list` that reach the build context. */
    context: (list) => list.filter((f) => !decide(f).ignored),
  };
}
