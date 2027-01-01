/**
 * How Tailwind finds class names, as this app does it (docs/learn.md, "The
 * Tailwind compiler"). Tailwind's own scanner (Oxide) is native code; its
 * compiler, which we use, only wants a list of words that could be classes
 * and ignores the ones that are not. So this reads a file as plain text, the
 * way the real scanner does: no HTML parser, no JavaScript engine, just runs
 * of characters a class name may have. A name put together from pieces
 * (`bg-${color}-600`) is never in the text, so it is never found.
 *
 * `tailwind.test.ts` compares it with Oxide on real files.
 */
import type { PageFile } from '../dom/files';

/** One word: name characters, with `[…]` and `(…)` values that may hold quotes. */
const WORD =
  /(?:[\w\-./%:!@*&+#~]|\[(?:\\.|'[^'\s]*'|"[^"\s]*"|`[^`\s]*`|\[[^\]\s]*\]|[^[\]\s"'`\\])*\]|\((?:'[^'\s]*'|"[^"\s]*"|\([^()\s]*\)|[^()\s"'`])*\))+/g;
/** What may stand right before a class name (or the start of the file), and right after, as in Oxide. */
const BEFORE = /[\s"'`.>}]/;
const AFTER = /[\s"'`:<=\\\]{]/;

/** Every word in a text that could be a utility class. The compiler drops what is not. */
export function classCandidates(text: string): string[] {
  const found = new Set<string>();
  const add = (word: string) => {
    if (/^[@!*a-zA-Z0-9[_-]/.test(word) && /[a-zA-Z\]]/.test(word)) found.add(word);
  };
  const scan = (part: string) => {
    for (const match of part.matchAll(WORD)) {
      const at = match.index;
      // A key ends with a colon (`flex: on`); a name does not.
      const word = match[0].replace(/:+$/, '');
      const next = part[at + word.length];
      if (next === undefined || AFTER.test(next)) {
        if (at === 0 || BEFORE.test(part[at - 1]!)) add(word);
        // `div.flex` (Pug, Slim): after a dot that is not a number's (`p-1.5`).
        const dot = word.replace(/[[(].*$/, '').search(/\.(?!\d)[^.]*$/);
        if (dot >= 0) add(word.slice(dot + 1));
      }
      // `['p-4', …]` and `({ 'p-4': on })`: names in quotes inside brackets count too.
      for (const inner of word.matchAll(/["'`]([^"'`\s]+)["'`]/g)) {
        if (inner[1] !== part) scan(inner[1]!);
      }
    }
  };
  scan(text);
  return [...found];
}

/** A `@source` pattern the compiler reports. */
export interface SourcePattern {
  base: string;
  pattern: string;
  negated: boolean;
}

/** `source(none)`, `source("…")` on the import, or null for automatic detection. */
export type SourceRoot = null | 'none' | { base: string; pattern: string };

const clean = (path: string) =>
  path
    .replace(/\\/g, '/')
    .split('/')
    .filter((part) => part && part !== '.' && part !== '..')
    .join('/');

/** A glob as a test on a step's file name. A folder (or a plain name) also covers what is in it. */
function matcher(pattern: string): (name: string) => boolean {
  const glob = clean(pattern);
  if (glob === '') return () => true;
  let re = '';
  let depth = 0;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === '*' && glob[i + 1] === '*') {
      re += '(?:.*/)?';
      i += glob[i + 2] === '/' ? 2 : 1;
      if (i === glob.length - 1) re += '.*';
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else if (c === '{') {
      re += '(?:';
      depth++;
    } else if (c === '}' && depth) {
      re += ')';
      depth--;
    } else if (c === ',' && depth) re += '|';
    else re += c.replace(/[.+^$()|[\]\\{}]/g, '\\$&');
  }
  if (depth) return () => false;
  const test = new RegExp(`^${re}(?:/.*)?$`);
  // The step's files are flat: `../src/button.js` and `button.js` are the same file here.
  return (path) =>
    test.test(path) || (!path.includes('/') && test.test(glob.replace(/[^/]*$/, '') + path));
}

/**
 * Where a step's file is in the project it stands for: its first line can say
 * so (`// path: node_modules/@acme/ui/panel.js`), else it is just its name.
 */
const pathOf = (file: PageFile): string =>
  clean(/^\s*(?:\/\/|\/\*|<!--)\s*path:\s*(\S+)/.exec(file.text)?.[1] ?? file.name);

/**
 * The files Tailwind scans: every file of the step but its style sheets and
 * `node_modules`, as automatic detection does, or only what `source(…)` and `@source` name.
 */
export function scannedFiles(
  files: PageFile[],
  root: SourceRoot,
  sources: SourcePattern[],
): PageFile[] {
  const auto = root === null ? () => true : root === 'none' ? () => false : matcher(root.pattern);
  const wanted = sources.filter((s) => !s.negated).map((s) => matcher(s.pattern));
  const refused = sources.filter((s) => s.negated).map((s) => matcher(s.pattern));
  return files.filter((file) => {
    const path = pathOf(file);
    if (refused.some((test) => test(path))) return false;
    if (wanted.some((test) => test(path))) return true;
    // Automatic detection skips style sheets and what git ignores.
    return !/\.css$|(?:^|\/)node_modules\//i.test(path) && auto(path);
  });
}
