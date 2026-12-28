// The Next.js plugin's project folder (docs/learn.md, "Node plugins"):
// shared by harness/services.mjs (which keeps `next dev` running in it) and
// harness/index.mjs (which writes a step's files into it before each check).
//
//   <plugin content>/project/   the template: a small Next.js app with every
//                               exercise's STARTER files (text files only)
//   <plugin root>/workspace/    the live project the learner edits (in the
//                               app's editor, or in VS Code); `next`, `react`
//                               and `typescript` resolve from
//                               <plugin root>/node_modules/, one folder up
//
// A step's editor buffer holds one or more files, each after a line
//
//   // ==== file: app/exercises/01-routing/about/page.tsx ====
//
// with the path relative to the workspace. The marker line is a separator,
// not part of any file.
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { deflateSync } from 'node:zlib';

export const FILE_MARK = /^\/\/ ==== file: (.+?) ====\s*$/;

/** Files a step may write: source, styles and small data files. */
const ALLOWED_EXT = /\.(tsx|ts|jsx|js|mjs|css|json|md)$/;
/** Never written or reset: the framework's own output and the dependencies. */
const PROTECTED = /^(node_modules|\.next|cache-lab\/\.next|cache-lab\/node_modules)(\/|$)/;

/** The demo values lesson 22 reads (not secrets). Written by the plugin, since `.env*` files never ship in a plugin. */
export const ENV_FILE = '.env.development';
export const ENV_TEXT = `# Written by Offerpath's Next.js plugin for the environment variables lesson.
# Demo values only: these are NOT real secrets.
NEXT_PUBLIC_APP_NAME=Next Playground
SECRET_API_KEY=demo-key-not-real
`;

export class BufferError extends Error {}

/**
 * The editor's buffer as files, in order: `[{ path, text }]`. Throws a
 * BufferError with a friendly message for a buffer the harness can't use.
 */
export function splitFiles(buffer) {
  const lines = String(buffer ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n');
  const files = [];
  let current = null;
  const before = [];
  for (const line of lines) {
    const m = FILE_MARK.exec(line);
    if (m) {
      current = { path: normalizePath(m[1]), lines: [] };
      files.push(current);
    } else if (current) current.lines.push(line);
    else before.push(line);
  }
  if (!files.length)
    throw new BufferError(
      'The editor has no file marker. Each file starts after a line like "// ==== file: app/page.tsx ====". Reset the step to get them back.',
    );
  if (before.some((l) => l.trim()))
    throw new BufferError(
      'There is code before the first "// ==== file: … ====" line. Move it under a file marker.',
    );
  const seen = new Set();
  return files.map(({ path, lines: body }) => {
    if (seen.has(path)) throw new BufferError(`The file ${path} appears twice in the editor.`);
    seen.add(path);
    const text = body.join('\n').replace(/\s+$/, '');
    return { path, text: text ? text + '\n' : '' };
  });
}

/** A marker's path, checked: relative, inside the workspace, a source file. */
export function normalizePath(raw) {
  const p = String(raw).trim().split('\\').join('/');
  if (!p || p.startsWith('/') || /^[a-zA-Z]:/.test(p))
    throw new BufferError(`"${raw}" is not a path inside the project (use a relative path like app/page.tsx).`);
  const norm = posix.normalize(p);
  if (norm.startsWith('..') || norm.split('/').includes('..'))
    throw new BufferError(`"${raw}" points outside the project.`);
  if (PROTECTED.test(norm)) throw new BufferError(`"${raw}" is a folder Next.js or npm owns; edit your source files only.`);
  if (!ALLOWED_EXT.test(norm))
    throw new BufferError(`"${raw}" is not a source file (.tsx, .ts, .js, .css, .json or .md).`);
  return norm.replace(/^\.\//, '');
}

/** Every file under `dir`, as `/`-separated paths relative to `base`. */
export function listFiles(dir, base = dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const rel = posix.join(...full.slice(base.length + 1).split(/[\\/]/));
    if (PROTECTED.test(rel)) continue;
    if (statSync(full).isDirectory()) listFiles(full, base, out);
    else out.push(rel);
  }
  return out;
}

const readText = (file) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

/** Writes a file only when its text changed (so the dev server isn't woken for nothing). */
export function writeIfChanged(file, text) {
  if (readText(file) === text) return false;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return true;
}

/**
 * Copies the template's files the workspace doesn't have yet. Never
 * overwrites: the learner's files win. Returns the paths it copied.
 */
export function copyMissing(template, workspace) {
  const copied = [];
  for (const rel of listFiles(template)) {
    const to = join(workspace, rel);
    if (existsSync(to)) continue;
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(template, rel), to);
    copied.push(rel);
  }
  return copied;
}

/**
 * The workspace, ready for `next dev`: the template's missing files, the
 * demo `.env.development`, and the two binary assets lesson 21 needs (a PNG
 * drawn here and the Geist font from Next's own package), since plugin files
 * are text only.
 */
export function ensureWorkspace({ root, template, workspace }) {
  mkdirSync(workspace, { recursive: true });
  const copied = copyMissing(template, workspace);
  const envFile = join(workspace, ENV_FILE);
  if (!existsSync(envFile)) writeFileSync(envFile, ENV_TEXT);
  const png = sunsetPng();
  for (const rel of ['public/hero.png', 'app/exercises/21-image-font/hero.png']) {
    const file = join(workspace, rel);
    if (!existsSync(file)) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, png);
    }
  }
  const font = join(root, 'node_modules', 'next', 'dist', 'next-devtools', 'server', 'font', 'geist-latin.woff2');
  const fontTo = join(workspace, 'app', 'exercises', '21-image-font', 'fonts', 'Geist-Regular.woff2');
  if (!existsSync(fontTo) && existsSync(font)) {
    mkdirSync(dirname(fontTo), { recursive: true });
    copyFileSync(font, fontTo);
  }
  return copied;
}

/** Removes empty folders up to (not including) `stop`. */
function pruneEmpty(dir, stop) {
  let d = dir;
  while (d.length > stop.length && d.startsWith(stop)) {
    try {
      if (readdirSync(d).length) return;
      rmdirSync(d);
    } catch {
      return;
    }
    d = dirname(d);
  }
}

/** Template files a check puts back: the source, never the configs (a changed next.config restarts the server). */
const RESTORED = /^(app\/|lib\/|data\/|cache-lab\/app\/|proxy\.ts$)/;
/** Where files the template doesn't have are removed: the exercise folders. */
const EXERCISES = /^(cache-lab\/)?app\/exercises\//;

/**
 * What it takes to make the workspace's source the template plus the step's
 * own files: `[{ path, text }]` to write and `[{ path, remove: true }]` to
 * delete, only where something differs. Template files that differ are
 * restored (except the step's own), files the template doesn't have in the
 * exercise folders are removed, and the step's files are written.
 *
 * Why the whole project and not only the step's folder: `next dev` reports a
 * build error (a syntax error, a server error.tsx) for EVERY page once it
 * has compiled the broken file, so one step's broken file would break every
 * other step's checks. The learner's work for each step lives in that
 * step's editor buffer, which the app writes back before its check. Files
 * outside the exercise folders that the template doesn't know (the
 * learner's own) are left alone.
 */
export function planWorkspace({ template, workspace, files }) {
  const ops = [];
  const keep = new Map(files.map((f) => [f.path, f.text]));
  const tFiles = listFiles(template).filter((rel) => RESTORED.test(rel));
  const tSet = new Set(tFiles);
  for (const rel of listFiles(join(workspace, 'app', 'exercises'), workspace).concat(
    listFiles(join(workspace, 'cache-lab', 'app', 'exercises'), workspace),
  )) {
    if (!EXERCISES.test(rel) || keep.has(rel) || tSet.has(rel) || isAsset(rel)) continue;
    ops.push({ path: rel, remove: true });
  }
  for (const rel of tFiles) {
    if (keep.has(rel)) continue;
    const text = readFileSync(join(template, rel), 'utf8');
    if (readText(join(workspace, rel)) !== text) ops.push({ path: rel, text });
  }
  for (const [rel, text] of keep) if (readText(join(workspace, rel)) !== text) ops.push({ path: rel, text });
  return ops;
}

/** Applies planWorkspace's operations. */
export function applyOps(workspace, ops) {
  for (const op of ops) {
    const file = join(workspace, op.path);
    if (op.remove) {
      rmSync(file, { force: true });
      pruneEmpty(dirname(file), workspace);
    } else writeIfChanged(file, op.text);
  }
}

/** planWorkspace and applyOps in one go; returns the paths it changed. */
export function syncWorkspace({ template, workspace, files }) {
  const ops = planWorkspace({ template, workspace, files });
  applyOps(workspace, ops);
  return ops.map((o) => o.path);
}

/** Binary files the plugin adds itself (never removed by a reset). */
const isAsset = (rel) => /\.(png|woff2)$/.test(rel);

/** A short hash, for the sync route's nonce. */
export const nonce = () =>
  createHash('sha1').update(`${process.pid}-${Date.now()}-${Math.random()}`).digest('hex').slice(0, 16);

/**
 * The page the harness rewrites before each check and polls until the dev
 * server serves the new nonce: by then it has seen the files written before
 * it. (A page, not a route handler: a route handler changed together with
 * proxy.ts can stay stale in Next 16.5's dev server.)
 */
export const syncPage = (value) => `// Written by Offerpath before each check, so it knows the dev server has seen your files.
// You can ignore this folder.
export default function OfferpathSync() {
  return <p id="offerpath-sync">${value}</p>;
}
`;
export const SYNC_PATH = 'offerpath-sync';

// ---------------------------------------------------------------- the PNG

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** A 640×360 picture of mountains at sunset (lesson 21's hero image), drawn as a PNG. */
export function sunsetPng(width = 640, height = 360) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  const ridge = (x, base, amp, f1, f2) =>
    base + amp * Math.sin(x * f1) + (amp / 2) * Math.sin(x * f2 + 1.3);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const t = y / height;
      // Sky: deep purple at the top to orange near the horizon.
      let r = Math.round(60 + 195 * t);
      let g = Math.round(30 + 110 * t * t);
      let b = Math.round(110 - 70 * t);
      const sun = Math.hypot(x - width * 0.62, y - height * 0.58);
      if (sun < 46) [r, g, b] = [255, 214, 120];
      if (y > ridge(x, height * 0.62, 26, 0.018, 0.041)) [r, g, b] = [74, 44, 92];
      if (y > ridge(x, height * 0.74, 18, 0.027, 0.013)) [r, g, b] = [38, 26, 58];
      const i = row + 1 + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
