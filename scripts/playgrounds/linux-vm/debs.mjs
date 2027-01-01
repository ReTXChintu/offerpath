// Debian packages without Debian: downloads the pinned .debs (packages.json),
// reads them without unpacking anything on this computer's disk (Windows can't
// store their links, owners and modes), and writes one cpio archive, the form
// in which Linux takes its first root file system. Used by build-vm.mjs.
/* eslint-disable no-console -- a command-line script */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** Downloads every package once into `dir`, five tries each, and checks its sha256. */
export async function fetchDebs({ snapshot, packages }, dir) {
  mkdirSync(dir, { recursive: true });
  const queue = packages.filter((p) => {
    const file = join(dir, `${p.sha256}.deb`);
    return !existsSync(file);
  });
  if (queue.length) console.log(`Downloading ${queue.length} Debian packages…`);
  const one = async (p) => {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(`${snapshot}/${p.file}`, { signal: AbortSignal.timeout(300_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        if (sha256(buf) !== p.sha256) throw new Error('checksum mismatch');
        writeFileSync(join(dir, `${p.sha256}.deb`), buf);
        return;
      } catch (e) {
        if (attempt === 5) throw new Error(`${p.file}: ${e.message}`);
        await new Promise((r) => setTimeout(r, attempt * 2000));
      }
    }
  };
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) await one(queue.shift());
    }),
  );
}

/** The members of an `ar` archive, which is what a .deb is. */
function arMembers(buf) {
  const out = {};
  for (let at = 8; at + 60 <= buf.length;) {
    const name = buf
      .toString('latin1', at, at + 16)
      .trim()
      .replace(/\/$/, '');
    const size = Number(buf.toString('latin1', at + 48, at + 58).trim());
    out[name] = buf.subarray(at + 60, at + 60 + size);
    at += 60 + size + (size % 2);
  }
  return out;
}

/** An .xz tar as a plain tar: with xz on Linux, with the system's bsdtar elsewhere. */
function plainTar(data, tmp) {
  const file = join(tmp, 'member.tar.xz');
  writeFileSync(file, data);
  try {
    if (process.platform === 'linux')
      return execFileSync('xz', ['-dc', file], { maxBuffer: 1 << 30 });
    const tar =
      process.platform === 'win32'
        ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
        : 'tar';
    return execFileSync(tar, ['--format=gnutar', '-cf', '-', '@member.tar.xz'], {
      cwd: tmp,
      maxBuffer: 1 << 30,
    });
  } finally {
    rmSync(file, { force: true });
  }
}

/** Reads a tar into entries: { path, type: 'file' | 'dir' | 'link' | 'hard', mode, uid, gid, mtime, data?, target? }. */
export function readTar(buf) {
  const entries = [];
  let longName = null;
  let longLink = null;
  const str = (at, len) => buf.toString('utf8', at, at + len).replace(/\0[\s\S]*$/, '');
  const oct = (at, len) => parseInt(str(at, len).trim() || '0', 8);
  for (let at = 0; at + 512 <= buf.length;) {
    if (buf[at] === 0) break;
    const size = oct(at + 124, 12);
    const type = String.fromCharCode(buf[at + 156] || 48);
    const data = buf.subarray(at + 512, at + 512 + size);
    const clean = (s) => s.replace(/^\.?\/+/, '').replace(/\/+$/, '');
    if (type === 'L') longName = data.toString('utf8').replace(/\0+$/, '');
    else if (type === 'K') longLink = data.toString('utf8').replace(/\0+$/, '');
    else {
      const ustar = buf.toString('latin1', at + 257, at + 263) === 'ustar\0';
      const prefix = ustar ? str(at + 345, 155) : '';
      const path = clean(longName ?? (prefix ? `${prefix}/${str(at, 100)}` : str(at, 100)));
      const target = longLink ?? str(at + 157, 100);
      longName = longLink = null;
      const kind = { 0: 'file', 1: 'hard', 2: 'link', 5: 'dir' }[type];
      if (!kind) throw new Error(`tar entry ${path}: type ${type} is not supported`);
      if (path && path !== '.')
        entries.push({
          path,
          type: kind,
          mode: oct(at + 100, 8) & 0o7777,
          uid: oct(at + 108, 8),
          gid: oct(at + 116, 8),
          mtime: oct(at + 136, 12),
          ...(kind === 'file' ? { data: Buffer.from(data) } : {}),
          ...(kind === 'link' ? { target } : {}),
          ...(kind === 'hard' ? { target: clean(target) } : {}),
        });
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return entries;
}

/** One package: its control files (name → entry) and its files. */
export function readDeb(buf, tmp) {
  const members = arMembers(buf);
  const pick = (prefix) => Object.entries(members).find(([n]) => n.startsWith(prefix))[1];
  return {
    control: readTar(plainTar(pick('control.tar'), tmp)),
    files: readTar(plainTar(pick('data.tar'), tmp)),
  };
}

/** A root file system in memory. Debian 12 keeps /bin, /sbin and /lib as links into /usr. */
export class Tree {
  entries = new Map();
  constructor() {
    for (const d of [
      'usr',
      'usr/bin',
      'usr/sbin',
      'usr/lib',
      'proc',
      'sys',
      'dev',
      'run',
      'mnt',
      'tmp',
    ])
      this.dir(d, d === 'tmp' ? 0o1777 : 0o755);
    for (const d of ['bin', 'sbin', 'lib']) this.link(d, `usr/${d}`);
  }
  static place(path) {
    return path.replace(/^(bin|sbin|lib)(?=\/)/, 'usr/$1');
  }
  set(e) {
    const path = Tree.place(e.path);
    if (['bin', 'sbin', 'lib'].includes(path)) return;
    const old = this.entries.get(path);
    if (old && old.type !== 'file' && e.type === 'dir') return;
    this.parents(path);
    this.entries.set(path, { uid: 0, gid: 0, mtime: 0, ...e, path });
  }
  parents(path) {
    const parts = path.split('/').slice(0, -1);
    for (let i = 1; i <= parts.length; i++) {
      const p = parts.slice(0, i).join('/');
      if (!this.entries.has(p))
        this.entries.set(p, { path: p, type: 'dir', mode: 0o755, uid: 0, gid: 0, mtime: 0 });
    }
  }
  dir(path, mode = 0o755) {
    this.set({ path, type: 'dir', mode });
  }
  file(path, data, mode = 0o644) {
    this.set({ path, type: 'file', mode, data: Buffer.from(data) });
  }
  link(path, target) {
    this.entries.set(path, { path, type: 'link', mode: 0o777, uid: 0, gid: 0, mtime: 0, target });
  }
  /** The tree as a "newc" cpio archive. Hard links become copies. */
  cpio() {
    const parts = [];
    let ino = 1;
    const add = (path, mode, e, data) => {
      const hex = (n) => (n >>> 0).toString(16).toUpperCase().padStart(8, '0');
      const name = Buffer.from(`${path}\0`);
      const head = Buffer.from(
        '070701' +
          [ino++, mode, e.uid, e.gid, 1, e.mtime, data.length, 0, 0, 0, 0, name.length, 0]
            .map(hex)
            .join(''),
      );
      const pad = (n) => Buffer.alloc((4 - (n % 4)) % 4);
      parts.push(head, name, pad(head.length + name.length), data, pad(data.length));
    };
    const none = Buffer.alloc(0);
    for (const path of [...this.entries.keys()].sort()) {
      const e = this.entries.get(path);
      if (e.type === 'dir') add(path, 0o040000 | e.mode, e, none);
      else if (e.type === 'link') add(path, 0o120777, e, Buffer.from(e.target));
      else {
        const from = e.type === 'hard' ? this.entries.get(Tree.place(e.target)) : e;
        if (!from?.data) throw new Error(`${path}: a hard link to ${e.target}, which isn't there`);
        add(path, 0o100000 | e.mode, e, from.data);
      }
    }
    add('TRAILER!!!', 0, { uid: 0, gid: 0, mtime: 0 }, none);
    return Buffer.concat(parts);
  }
}
