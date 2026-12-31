// Finds the learner's own Dart SDK (plugin.json `requires: ["dart-sdk-3"]`),
// the way the .NET plugin finds the .NET SDK: nothing is downloaded, the
// plugin uses the Dart that is already on this computer.
//
// Dart comes two ways, and both are found:
//   - the Dart SDK itself: `dart` on PATH is the real program, in <sdk>/bin;
//   - Flutter: `flutter/bin` is on PATH and holds only wrapper scripts
//     (`dart`, `dart.bat`, `flutter`); the real SDK is in
//     flutter/bin/cache/dart-sdk, which Flutter downloads on its first run.
// After PATH come the usual install folders. The helper's environment has no
// home folder of the user's (docs/learn.md, "The Node helper"), so PATH is
// the main way; FLUTTER_ROOT and DART_SDK are read when they are set.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';

/** The oldest Dart the lessons and the check library are written for (records, patterns, sealed classes). */
export const MIN_DART = [3, 0];

export const NEEDS_DART =
  'This plugin needs the Dart SDK, version 3.0 or newer. If you have Flutter, add its bin folder (for example C:\\flutter\\bin) to PATH and run "flutter doctor" once. Otherwise install Dart from https://dart.dev/get-dart. Then restart Offerpath and press Check again.';
export const FLUTTER_NOT_READY =
  'Flutter is on PATH, but it has not downloaded its Dart SDK yet. Run "flutter doctor" once in a terminal, then press Check again.';
export const oldDart = (version) =>
  `This plugin needs Dart 3.0 or newer (records, patterns and sealed classes), and this computer has Dart ${version}. Update it with "flutter upgrade", or from https://dart.dev/get-dart, then press Check again.`;

const WIN = process.platform === 'win32';
const EXE = WIN ? '.exe' : '';

/** `<sdk>/bin/dart` when `sdk` is a Dart SDK folder. */
function sdkAt(sdk, via) {
  if (!sdk) return null;
  const dart = join(sdk, 'bin', `dart${EXE}`);
  if (!existsSync(dart)) return null;
  // Newer SDKs ship the VM as its own program; older ones run scripts with `dart` itself.
  const vm = join(sdk, 'bin', `dartvm${EXE}`);
  return { sdk, dart, vm: existsSync(vm) ? vm : null, via };
}

/** What one folder holds: a Dart SDK's bin, Flutter's bin (with or without its SDK), or nothing. */
function lookIn(dir) {
  if (!dir) return null;
  // Flutter's bin: wrapper scripts next to cache/dart-sdk.
  const flutter = ['flutter', 'flutter.bat'].some((f) => existsSync(join(dir, f)));
  if (flutter) {
    return sdkAt(join(dir, 'cache', 'dart-sdk'), 'flutter') ?? { flutterWithoutSdk: dir };
  }
  const dart = join(dir, `dart${EXE}`);
  if (!existsSync(dart)) return null;
  // A link (Homebrew, apt) points into the real SDK.
  let real = dart;
  try {
    real = realpathSync(dart);
  } catch {
    /* keep the path as it is */
  }
  return sdkAt(dirname(dirname(real)), 'dart');
}

/** "3.13.2" from `<sdk>/version`, else from `dart --version`. */
function versionOf(found) {
  try {
    const text = readFileSync(join(found.sdk, 'version'), 'utf8').trim();
    if (/^\d+\.\d+/.test(text)) return text;
  } catch {
    /* ask the program */
  }
  const r = spawnSync(found.dart, ['--version'], {
    encoding: 'utf8',
    timeout: 20_000,
    windowsHide: true,
  });
  return /(\d+\.\d+\.\d+[^\s]*)/.exec(`${r.stdout ?? ''}${r.stderr ?? ''}`)?.[1] ?? null;
}

const atLeast = (version, [major, minor]) => {
  const [a, b] = String(version)
    .split('.')
    .map((n) => parseInt(n, 10));
  return a > major || (a === major && b >= minor);
};

/** The folders to look in, in order: what the environment names, PATH, then the usual places. */
function candidates(env, guess) {
  const dirs = [
    env.DART_SDK && join(env.DART_SDK, 'bin'),
    env.FLUTTER_ROOT && join(env.FLUTTER_ROOT, 'bin'),
    ...(env.PATH ?? env.Path ?? '').split(delimiter),
  ];
  if (guess) {
    if (WIN) {
      const programs = env.ProgramFiles ?? 'C:\\Program Files';
      dirs.push(
        'C:\\tools\\dart-sdk\\bin',
        join(programs, 'Dart', 'dart-sdk', 'bin'),
        'C:\\flutter\\bin',
        'C:\\src\\flutter\\bin',
        'C:\\tools\\flutter\\bin',
        'D:\\flutter\\bin',
      );
    } else {
      dirs.push(
        '/usr/lib/dart/bin',
        '/opt/homebrew/bin',
        '/usr/local/bin',
        '/opt/flutter/bin',
        '/usr/local/flutter/bin',
        '/opt/homebrew/share/flutter/bin',
      );
    }
  }
  return dirs.filter(Boolean);
}

/**
 * The Dart to use: `{ ok: true, sdk, dart, vm, version, via }`, or
 * `{ ok: false, error: 'no-dart' | 'flutter-not-ready' | 'old-dart', message }`.
 * `guess: false` (or OFFERPATH_DART_NO_GUESS=1) looks only where the environment says (tests).
 */
export function findDart(env = process.env, { guess = env.OFFERPATH_DART_NO_GUESS !== '1' } = {}) {
  let flutterWithoutSdk = false;
  let old = null;
  for (const dir of candidates(env, guess)) {
    const found = lookIn(dir);
    if (!found) continue;
    if (found.flutterWithoutSdk) {
      flutterWithoutSdk = true;
      continue;
    }
    const version = versionOf(found);
    if (!version) continue;
    if (!atLeast(version, MIN_DART)) {
      // Keep looking: a newer Dart may come later on PATH.
      old ??= version;
      continue;
    }
    return { ok: true, ...found, version };
  }
  if (old) return { ok: false, error: 'old-dart', version: old, message: oldDart(old) };
  return flutterWithoutSdk
    ? { ok: false, error: 'flutter-not-ready', message: FLUTTER_NOT_READY }
    : { ok: false, error: 'no-dart', message: NEEDS_DART };
}
