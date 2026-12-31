// How the pack's Java is started: shared by the service (harness/services.mjs)
// and the pack build (deps/build-pack.mjs), because the class archive made at
// build time is only used with the same class path and garbage collector.
import { readdirSync, statSync } from 'node:fs';
import { delimiter, join } from 'node:path';

export const JAVA = process.platform === 'win32' ? 'bin/java.exe' : 'bin/java';
/** Java's class data sharing archive: the classes of a training run, ready to map into memory. */
export const ARCHIVE = 'lab.jsa';
/** The heap learner code may fill; the JVM itself needs about as much again. */
export const HEAP_MB = 384;

/**
 * The runner first, then the biggest jars: while Java records its class archive,
 * it compares every class it loads with each jar before the right one, so with
 * 131 jars in name order the training took about twice as long.
 */
export function classPath(packData) {
  const lib = join(packData, 'lib');
  const rank = (f) => (f === 'lab-runner.jar' ? Infinity : statSync(join(lib, f)).size);
  return readdirSync(lib)
    .filter((f) => f.endsWith('.jar'))
    .map((f) => [f, rank(f)])
    .sort(([a, x], [b, y]) => (x === y ? (a < b ? -1 : 1) : y - x))
    .map(([f]) => join(lib, f))
    .join(delimiter);
}

/** `java` arguments. Java gets its temporary and home folder by name: the desktop's helper has no TEMP or USERPROFILE. */
export function javaArgs({ packData, tmp, home, extra = [] }) {
  return [
    '-Xms48m',
    `-Xmx${HEAP_MB}m`,
    '-XX:+UseSerialGC',
    '-XX:TieredStopAtLevel=1',
    '-XX:-UsePerfData',
    '-XX:-CreateCoredumpOnCrash',
    `-XX:ErrorFile=${join(tmp, 'crash.log')}`,
    `-Djava.io.tmpdir=${tmp}`,
    `-Duser.home=${home}`,
    '-Duser.language=en',
    '-Duser.country=US',
    '-Dspring.test.context.cache.maxSize=1',
    '--enable-native-access=ALL-UNNAMED',
    ...extra,
    '-cp',
    classPath(packData),
    'lab.Main',
  ];
}
