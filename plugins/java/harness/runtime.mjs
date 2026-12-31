// How the pack's Java is started: shared by the service (harness/services.mjs)
// and the pack build (deps/build-pack.mjs), because the AOT cache made at build
// time is only used when the class path and these flags are the same.
import { readdirSync } from 'node:fs';
import { delimiter, join } from 'node:path';

export const JAVA = process.platform === 'win32' ? 'bin/java.exe' : 'bin/java';
export const AOT_CACHE = 'lab.aot';
/** The heap learner code may fill; the JVM itself needs about as much again. */
export const HEAP_MB = 384;

/** The runner first, then every jar in name order. */
export function classPath(packData) {
  const lib = join(packData, 'lib');
  const jars = readdirSync(lib).filter((f) => f.endsWith('.jar')).sort();
  return ['lab-runner.jar', ...jars.filter((f) => f !== 'lab-runner.jar')].map((f) => join(lib, f)).join(delimiter);
}

/** `java` arguments. Java gets its temporary and home folder by name: the desktop's helper has no TEMP or USERPROFILE. */
export function javaArgs({ packData, tmp, home, extra = [] }) {
  return [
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
