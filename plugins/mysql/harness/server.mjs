// Starts and stops one private MySQL server: a child process that listens only
// on 127.0.0.1, on a free port, with its data in a folder of its own. Used by
// services.mjs (the shared server of the Node helper) and by deps/build-pack.mjs
// (to make the ready data folder the pack ships).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';

import { MYSQLD } from './version.mjs';

/** Small and quick: the data is thrown away, so nothing waits for the disk. */
export const COMMON_ARGS = [
  '--no-defaults',
  '--skip-log-bin',
  '--innodb-doublewrite=OFF',
  '--innodb-flush-log-at-trx-commit=0',
  '--innodb-buffer-pool-size=48M',
  '--innodb-buffer-pool-load-at-startup=OFF',
  '--innodb-buffer-pool-dump-at-shutdown=OFF',
  '--innodb-redo-log-capacity=16M',
  '--innodb-data-file-path=ibdata1:12M:autoextend',
  '--character-set-server=utf8mb4',
  '--collation-server=utf8mb4_0900_ai_ci',
  '--default-time-zone=+00:00',
];

/**
 * The performance schema stays on (the checks read lock waits and rows examined
 * from it), without the parts nothing reads: about 130 MB of memory less.
 */
const SMALL_PERFORMANCE_SCHEMA = [
  'max-thread-instances=100',
  'error-size=0',
  'digests-size=200',
  'max-sql-text-length=1024',
  'accounts-size=5',
  'hosts-size=5',
  'users-size=5',
  'events-waits-history-size=0',
  'events-waits-history-long-size=0',
  'events-stages-history-long-size=0',
  'events-statements-history-long-size=0',
  'events-transactions-history-long-size=0',
  'max-memory-classes=0',
  'max-mutex-classes=0',
  'max-rwlock-classes=0',
  'max-cond-classes=0',
  'max-file-classes=0',
].map((a) => `--performance-schema-${a}`);

const RUN_ARGS = [
  '--bind-address=127.0.0.1',
  // Only this computer can connect, so there is no TLS (making its keys takes half a second).
  '--tls-version=',
  '--auto-generate-certs=OFF',
  '--mysqlx=OFF',
  '--skip-name-resolve',
  '--max-connections=60',
  '--table-open-cache=400',
  '--table-definition-cache=400',
  '--secure-file-priv=NULL',
  '--local-infile=OFF',
  '--event-scheduler=OFF',
  // More pages per estimate, so a query gets the same plan in every run.
  '--innodb-stats-persistent-sample-pages=128',
  ...SMALL_PERFORMANCE_SCHEMA,
];

const slashes = (p) => p.split('\\').join('/');

export function serverEnv(base) {
  if (process.platform === 'win32') return process.env;
  const libs = path.join(base, 'lib', 'private');
  return { ...process.env, LD_LIBRARY_PATH: libs };
}

/** A port nobody uses right now (MySQL has no "any free port" option of its own). */
const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

/** MySQL's own error lines, for a message a person can act on. */
function readLog(file) {
  try {
    return readFileSync(file, 'utf8')
      .split('\n')
      .filter((l) => /\[ERROR\]/.test(l))
      .slice(-3)
      .join('\n');
  } catch {
    return '';
  }
}

/** 0xC0000135: Windows did not find a DLL; mysqld needs Microsoft's Visual C++ runtime. */
const DLL_NOT_FOUND = 3221225781;

/**
 * `--tmpdir`: the desktop app starts the helper with a minimal environment, without
 * TEMP. Windows then offers C:\Windows for temporary files, and mysqld aborts.
 */
async function startOnce({ base, data, initSql }) {
  const port = await freePort();
  const log = path.join(data, 'server.log');
  const initFile = path.join(data, 'init.sql');
  const pidFile = path.join(data, 'server.pid');
  writeFileSync(initFile, initSql ?? '', { mode: 0o600 });
  const args = [
    ...COMMON_ARGS,
    ...RUN_ARGS,
    `--basedir=${slashes(base)}`,
    `--datadir=${slashes(data)}`,
    `--tmpdir=${slashes(data)}`,
    `--port=${port}`,
    `--log-error=${slashes(log)}`,
    `--init-file=${slashes(initFile)}`,
    `--pid-file=${slashes(pidFile)}`,
  ];
  // On Windows mysqld is two processes, a monitor and the real server: killing the
  // first would leave the second running. This makes it one.
  if (process.platform === 'win32') args.push('--no-monitor');
  // A UNIX socket path may have at most 107 characters: the lab uses TCP only.
  if (process.platform !== 'win32') args.push(`--socket=/tmp/offerpath-mysql-${port}.sock`);
  if (process.platform !== 'win32' && process.getuid?.() === 0) args.push('--user=root');
  const child = spawn(path.join(base, MYSQLD), args, {
    cwd: data,
    stdio: 'ignore',
    windowsHide: true,
    env: serverEnv(base),
  });
  let ended = null;
  child.once('error', (e) => (ended ??= e.message));
  child.once('exit', (code, signal) => (ended ??= signal ?? code));
  return { child, port, log, initFile, ended: () => ended };
}

/** Whether MySQL greets us on the port (its first packet), with the init file done. */
const greets = (port) =>
  new Promise((resolve) => {
    const s = net.connect({ port, host: '127.0.0.1' });
    const done = (v) => {
      s.destroy();
      resolve(v);
    };
    s.setTimeout(1000, () => done(false));
    s.once('error', () => done(false));
    s.once('data', (d) => done(d.length > 5 && d[4] === 10));
  });

/**
 * Starts mysqld and waits until it accepts connections. `initSql` runs first
 * (one statement per line). Tries again on another port when somebody took it.
 */
export async function startServer({ base, data, initSql, timeoutMs = 120_000 }) {
  if (!existsSync(path.join(base, MYSQLD)))
    throw new Error('MySQL is missing from this plugin’s pack. Reinstall the plugin.');
  let last = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    const server = await startOnce({ base, data, initSql });
    const until = Date.now() + timeoutMs;
    while (server.ended() === null && Date.now() < until) {
      if (await greets(server.port)) {
        rmSync(server.initFile, { force: true });
        return {
          port: server.port,
          pid: server.child.pid,
          child: server.child,
          stop: () => stopServer(server.child),
        };
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    const code = server.ended();
    await stopServer(server.child);
    last = readLog(server.log);
    if (code === DLL_NOT_FOUND)
      throw new Error(
        'MySQL could not start: this Windows has no Microsoft Visual C++ runtime. Install "Microsoft Visual C++ Redistributable (x64)" from Microsoft, then check again.',
      );
    if (!/bind on TCP\/IP port|Do you already have another mysqld/i.test(last)) break;
  }
  throw new Error(`MySQL did not start.${last ? `\n${last}` : ''}`);
}

/** Ends the server at once: its data is thrown away, so there is nothing to save. */
export function stopServer(child, graceMs = 3000) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, graceMs);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill('SIGKILL');
  });
}

/** Creates an empty data folder (about 20 s; done once, when the pack is built). */
export function initialize({ base, data }) {
  const args = [
    ...COMMON_ARGS,
    '--initialize-insecure',
    `--basedir=${slashes(base)}`,
    `--datadir=${slashes(data)}`,
    `--tmpdir=${slashes(data)}`,
    '--console',
  ];
  if (process.platform !== 'win32' && process.getuid?.() === 0) args.push('--user=root');
  const r = spawnSync(path.join(base, MYSQLD), args, {
    encoding: 'utf8',
    windowsHide: true,
    env: serverEnv(base),
  });
  if (r.status !== 0) {
    const why = `${r.error?.message ?? ''}\n${r.stderr ?? ''}\n${r.stdout ?? ''}`.trim();
    throw new Error(`mysqld --initialize failed (${r.status}).\n${why.slice(-2000)}`);
  }
}
