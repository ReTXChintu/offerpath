// Started once per Node helper and shared by every MySQL run: one real MySQL
// server from the dependency pack (pack-data/mysql), on 127.0.0.1 and a free
// port. It works on a copy of the ready data folder (pack-data/data) under
// runs/, which the helper clears at its next start, so nothing a run does
// outlives it. Each run uses its own database and drops it at the end.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { startServer } from './server.mjs';
import { MYSQLD } from './version.mjs';

let server = null;
let data = null;
let note = null;

/** The program a process id runs now, or '' when it is gone. */
function programOf(pid) {
  try {
    if (process.platform === 'win32')
      return execFileSync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue).Path`],
        { encoding: 'utf8', windowsHide: true, timeout: 15_000 },
      ).trim();
    return readlinkSync(`/proc/${Number(pid)}/exe`);
  } catch {
    return '';
  }
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

/** Where a helper notes its server's process id: outside runs/, which the next helper clears first. */
const noteOf = (root, helperPid) => path.join(root, 'pack-data', `server-of-${helperPid}.pid`);

/**
 * A helper that was killed can leave its server running (on Windows the desktop's
 * Job Object prevents that). When the helper that wrote a note is gone, end its
 * server, if that process really is this plugin's own mysqld.
 */
export function endLeftovers(root) {
  const mine = path.resolve(root, 'pack-data', 'mysql', MYSQLD).toLowerCase();
  for (const name of readdirSync(path.join(root, 'pack-data'))) {
    const helperPid = Number(/^server-of-(\d+)\.pid$/.exec(name)?.[1]);
    if (!helperPid || (alive(helperPid) && helperPid !== process.pid)) continue;
    const note = noteOf(root, helperPid);
    try {
      const pid = Number(readFileSync(note, 'utf8'));
      if (pid && alive(pid) && path.resolve(programOf(pid)).toLowerCase() === mine) process.kill(pid, 'SIGKILL');
    } catch {
      /* it ended in the meantime */
    }
    rmSync(note, { force: true });
  }
  // Data folders of helpers that are gone.
  const runs = path.join(root, 'runs');
  for (const name of existsSync(runs) ? readdirSync(runs) : []) {
    const helperPid = Number(/^mysql-(\d+)-/.exec(name)?.[1]);
    if (!helperPid || alive(helperPid)) continue;
    try {
      rmSync(path.join(runs, name), { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch {
      /* a file is still held: the next start tries again */
    }
  }
}

export async function start({ root }) {
  const ready = path.join(root, 'pack-data', 'data');
  if (!existsSync(ready)) throw new Error('MySQL’s data is missing from this plugin’s pack. Reinstall the plugin.');
  endLeftovers(root);
  data = path.join(root, 'runs', `mysql-${process.pid}-${randomBytes(3).toString('hex')}`);
  mkdirSync(path.dirname(data), { recursive: true });
  cpSync(ready, data, { recursive: true });
  // New passwords at every start: other programs on this computer can reach the port, not the server.
  const harness = randomBytes(18).toString('hex');
  const learner = randomBytes(18).toString('hex');
  server = await startServer({
    base: path.join(root, 'pack-data', 'mysql'),
    data,
    initSql: [
      `ALTER USER 'harness'@'127.0.0.1' IDENTIFIED BY '${harness}'`,
      `ALTER USER 'learner'@'127.0.0.1' IDENTIFIED BY '${learner}'`,
      // Copying the sample tables is about a third faster without it, and nobody recovers this data.
      'ALTER INSTANCE DISABLE INNODB REDO_LOG',
      '',
    ].join(';\n'),
  });
  note = noteOf(root, process.pid);
  writeFileSync(note, String(server.pid));
  return {
    host: '127.0.0.1',
    port: server.port,
    pid: server.pid,
    harness: { user: 'harness', password: harness },
    learner: { user: 'learner', password: learner },
  };
}

export async function stop() {
  try {
    await server?.stop();
    if (note) rmSync(note, { force: true });
    if (data) rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch {
    /* already gone, or a file is still held: the next start clears runs/ */
  }
  server = null;
  data = null;
  note = null;
}
