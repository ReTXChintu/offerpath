// Helpers shared by the playground converters (convert-<id>.mjs).
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The workspace folder that holds interview-lab/ (the repo's parent, or further up from a worktree). */
export const WORKSPACE = (() => {
  let dir = join(REPO, '..');
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, 'interview-lab'))) return dir;
    dir = join(dir, '..');
  }
  return join(REPO, '..');
})();

/** `5. Window functions` → `{ order: 5, title: 'Window functions' }`. */
export function splitGroup(group) {
  const m = /^(\d+)\.\s*(.+)$/.exec(group ?? '');
  return m
    ? { order: Number(m[1]), title: m[2].trim() }
    : { order: 0, title: (group ?? '').trim() };
}

export const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

export const pad = (n) => String(n).padStart(2, '0');

/** Writes hints as the lesson format's `### hints` list. */
export function hintsBlock(hints) {
  return hints
    .map((h, i) =>
      `${i + 1}. ${h
        .split('\n')
        .map((l, j) => (j === 0 || !l ? l : `   ${l}`))
        .join('\n')}`.trimEnd(),
    )
    .join('\n');
}

/** One step block of lesson.md. */
export function stepBlock({ id, meta, sections }) {
  const lines = [`## step ${id}`];
  for (const [k, v] of Object.entries(meta)) {
    if (v === undefined || v === null || v === '') continue;
    lines.push(`${k}: ${Array.isArray(v) ? `[${v.join(', ')}]` : v}`);
  }
  for (const [name, text] of Object.entries(sections)) {
    if (!text || !String(text).trim()) continue;
    lines.push('', `### ${name}`, String(text).trim());
  }
  return lines.join('\n');
}

export function lessonFile({ meta, steps }) {
  const front = Object.entries(meta)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.join(', ')}]` : v}`)
    .join('\n');
  return `---\n${front}\n---\n\n${steps.map(stepBlock).join('\n\n')}\n`;
}

/** Writes `files` (path → text) into `dir`, after emptying its lessons/ unless `clean` is false. */
export function writePlugin(dir, files, { clean = true } = {}) {
  if (clean) rmSync(join(dir, 'lessons'), { recursive: true, force: true });
  for (const [path, text] of Object.entries(files)) {
    const full = join(dir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text.endsWith('\n') ? text : text + '\n');
  }
}

/** A function's source as an expression (method shorthand becomes a function). */
export function fnSource(fn) {
  const src = fn.toString();
  if (/^(async\s+)?function\b/.test(src) || /^(async\s+)?(\([^)]*\)|\w+)\s*=>/.test(src))
    return src;
  return src.replace(/^(async\s+)?(\w+)\s*\(/, (_m, a) => `${a ?? ''}function (`);
}
