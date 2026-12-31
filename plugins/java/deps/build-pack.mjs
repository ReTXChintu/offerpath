// The Java plugin's dependency pack build step, run by
// scripts/playgrounds/build-packs.mjs inside the pack folder. It puts into pack-data/:
//
//   runtime/   a trimmed Java 25 (Eclipse Temurin, pinned in runner-src/jdk.json):
//              jlink keeps the modules javac, Spring Boot and Hibernate need
//   lib/       the Spring Boot, JPA, H2, JUnit and Mockito jars pinned by version and
//              sha256 in runner-src/jars.json, and lab-runner.jar (runner-src/lab)
//   lab.jsa    Java's own class archive (class data sharing): the classes of a training
//              run, already parsed, so Java and the first Spring start need less than
//              half the time
//
// The jars come from Maven Central, here and never on the learner's computer. The
// downloads are kept in .cache/playground-packs/java/ for the next build.
/* eslint-disable no-console -- a build script */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';

import { ARCHIVE, JAVA } from './harness/runtime.mjs';

/** plugins/java, found from the pack folder (.cache/playground-packs/stage/java). */
function pluginFolder() {
  for (let dir = resolve(process.cwd()); ; dir = dirname(dir)) {
    const candidate = join(dir, 'plugins', 'java');
    if (existsSync(join(candidate, 'runner-src', 'jars.json'))) return candidate;
    if (dir === dirname(dir)) throw new Error('Could not find plugins/java/runner-src from ' + process.cwd());
  }
}

const plugin = pluginFolder();
const source = join(plugin, 'runner-src');
const cache = resolve(plugin, '..', '..', '.cache', 'playground-packs', 'java');
const packData = join(process.cwd(), 'pack-data');
const lib = join(packData, 'lib');
const platform = `${process.platform}-${process.arch}`;
const WIN = process.platform === 'win32';
const TAR = WIN ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
const read = (file) => JSON.parse(readFileSync(join(source, file), 'utf8'));
const mb = (n) => `${(n / 1e6).toFixed(0)} MB`;
const run = (program, args) => execFileSync(program, args, { stdio: ['ignore', 'inherit', 'inherit'] });

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/** The file from the cache or the web, refused unless its sha256 is the pinned one. */
async function fetched(url, sum) {
  const file = join(cache, url.split('/').pop());
  if (!existsSync(file)) {
    mkdirSync(cache, { recursive: true });
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await pipeline(Readable.fromWeb(res.body), createWriteStream(`${file}.part`));
        break;
      } catch (e) {
        if (attempt === 4) throw new Error(`${url}: ${e.message}`, { cause: e });
        await new Promise((r) => setTimeout(r, attempt * 2000));
      }
    }
    renameSync(`${file}.part`, file);
  }
  const got = await sha256(file);
  if (got !== sum) {
    rmSync(file, { force: true });
    throw new Error(`Checksum mismatch for ${url}: ${got}, expected ${sum}.`);
  }
  return file;
}

function filesIn(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name));
}
const sizeOf = (dir) => filesIn(dir).reduce((n, f) => n + statSync(f).size, 0);

/** The pinned JDK, unpacked once. */
async function jdk() {
  const { version, builds } = read('jdk.json');
  const build = builds[platform];
  if (!build) throw new Error(`No pinned JDK for ${platform} in plugins/java/runner-src/jdk.json.`);
  const dir = join(cache, `jdk-${version}-${platform}`);
  if (!existsSync(dir)) {
    console.log(`java: the Temurin JDK ${version} for ${platform}…`);
    const archive = await fetched(build.url, build.sha256);
    rmSync(`${dir}.part`, { recursive: true, force: true });
    mkdirSync(`${dir}.part`, { recursive: true });
    run(TAR, ['-xf', archive, '-C', `${dir}.part`]);
    renameSync(`${dir}.part`, dir);
  }
  const top = join(dir, readdirSync(dir).find((n) => n.startsWith('jdk')));
  return process.platform === 'darwin' ? join(top, 'Contents', 'Home') : top;
}

const MODULES = [
  'java.base',
  'java.compiler',
  'java.desktop', // java.beans, which Spring uses
  'java.instrument',
  'java.logging',
  'java.management',
  'java.naming',
  'java.net.http',
  'java.security.jgss',
  'java.sql',
  'java.transaction.xa',
  'java.xml',
  'jdk.compiler',
  'jdk.management',
  'jdk.net',
  'jdk.unsupported',
  'jdk.zipfs',
];

function runtime(home) {
  const out = join(packData, 'runtime');
  const exe = WIN ? '.exe' : '';
  run(join(home, 'bin', `jlink${exe}`), [
    '--add-modules', MODULES.join(','),
    '--strip-java-debug-attributes', '--no-header-files', '--no-man-pages',
    '--compress', 'zip-0', // the pack is compressed as a whole; plain classes start faster
    '--generate-cds-archive',
    '--output', out,
  ]);
  // Not needed here: `javac --release` data, the import library, the archive for heaps over 32 GB, other programs.
  for (const f of filesIn(out))
    if (/[\\/](ct\.sym|jvm\.lib|classes_nocoops\.jsa|classlist|javaw\.exe|(javac|jar|keytool|rmiregistry|serialver|jrunscript)(\.exe)?)$/.test(f))
      rmSync(f, { force: true });
  return out;
}

async function jars() {
  mkdirSync(lib, { recursive: true });
  const list = read('jars.json');
  const queue = [...list];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let j; (j = queue.shift()); ) {
        const [group, artifact, version] = j.jar.split(':');
        const url = `https://repo1.maven.org/maven2/${group.replaceAll('.', '/')}/${artifact}/${version}/${artifact}-${version}.jar`;
        cpSync(await fetched(url, j.sha256), join(lib, `${artifact}-${version}.jar`));
      }
    }),
  );
  return list.length;
}

function runner(home) {
  const classes = join(process.cwd(), 'runner-classes');
  rmSync(classes, { recursive: true, force: true });
  const exe = WIN ? '.exe' : '';
  const files = readdirSync(join(source, 'lab')).map((f) => join(source, 'lab', f));
  run(join(home, 'bin', `javac${exe}`), ['-parameters', '-Xlint:all,-processing,-classfile,-serial', '-proc:none', '-d', classes, '-cp', join(lib, '*'), ...files]);
  for (const f of ['META-INF', 'mockito-extensions']) cpSync(join(source, f), join(classes, f), { recursive: true });
  run(join(home, 'bin', `jar${exe}`), ['--create', '--file', join(lib, 'lab-runner.jar'), '-C', classes, '.']);
  rmSync(classes, { recursive: true, force: true });
}

/** Solutions that use the parts Warm.java (web and JPA) doesn't: JUnit, Mockito, security, actuator, test slices. */
const TRAINING = [
  '08-memory/steps/02-thread-local-leak',
  '11-testing/steps/02-mockito',
  '13-spring-rest/steps/03-problem-details',
  '15-spring-security/steps/02-jwt',
  '16-spring-config/steps/02-health',
  '17-project/steps/02-api',
  '17-project/steps/03-tests',
];

/** Runs them on a runner that writes down which classes it loaded. */
async function train() {
  const { Runner } = await import(pathToFileURL(join(process.cwd(), 'harness', 'services.mjs')).href);
  const { buildJob } = await import(pathToFileURL(join(process.cwd(), 'harness', 'index.mjs')).href);
  const archive = join(packData, ARCHIVE);
  const workDir = join(process.cwd(), 'train');
  // Recording is slow: minutes for the first Spring start on a busy computer.
  const patient = 15 * 60_000;
  const trainer = new Runner({
    packData,
    workDir,
    extra: [`-XX:ArchiveClassesAtExit=${archive}`, '-Dlab.training=true'],
  });
  await trainer.start();
  const answers = [await trainer.send({ action: 'warm-spring' }, patient)];
  for (const step of TRAINING) {
    const dir = join(plugin, 'lessons', step);
    const extra = {};
    for (const n of readdirSync(dir, { withFileTypes: true }))
      if (n.isFile() && !/^(starter|solution)\./.test(n.name)) extra[n.name] = readFileSync(join(dir, n.name), 'utf8');
    answers.push(await trainer.send({ ...buildJob({ extra }, readFileSync(join(dir, 'solution.java'), 'utf8')), checkMs: patient }, patient));
  }
  const failed = answers.find((a) => a.crashed || a.stopped || a.result?.error || a.result?.compileErrors);
  if (failed || trainer.restarts) throw new Error('The training run failed: ' + JSON.stringify(failed ?? 'started again').slice(0, 1000));
  // The end of stdin ends the runner, which then writes the archive.
  const proc = trainer.proc;
  const gone = new Promise((r) => proc.once('exit', r));
  proc.stdin.end();
  await gone;
  rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  if (!existsSync(archive)) throw new Error('Java wrote no class archive.');
  return statSync(archive).size;
}

const started = Date.now();
rmSync(packData, { recursive: true, force: true });
mkdirSync(packData, { recursive: true });
const home = await jdk();
const rt = runtime(home);
const count = await jars();
runner(home);
// The archive is only valid for files of the same size and time; an archive keeps whole seconds.
const when = new Date('2026-01-01T00:00:00Z');
for (const f of filesIn(packData)) utimesSync(f, when, when);
console.log(`java: runtime ${mb(sizeOf(rt))}, ${count} jars and the runner ${mb(sizeOf(lib))}; training the class archive (some minutes)…`);
const trained = await train();
execFileSync(join(rt, JAVA), ['-version'], { stdio: 'inherit' });
console.log(`java: ${ARCHIVE} ${mb(trained)}; done in ${Math.round((Date.now() - started) / 1000)} s.`);
