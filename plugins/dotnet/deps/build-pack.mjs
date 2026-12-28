// The .NET plugin's dependency pack build step, run by
// scripts/playgrounds/build-packs.mjs inside the pack folder (after an empty
// `npm ci`: the plugin has no npm packages).
//
// It publishes the long-running C# runner (plugins/dotnet/runner-src/) into
// pack-data/runner/: framework-dependent for this OS and CPU, ReadyToRun
// (precompiled, so the runner starts in about half the time), English
// resources only. NuGet packages (Roslyn, ASP.NET Core TestHost and JwtBearer,
// EF Core with SQLite, xUnit, NUnit, Moq, NSubstitute, FluentValidation) are
// restored here, at build time, so the learner's computer never needs NuGet or
// a network: only the .NET 8 runtime that comes with the .NET 8 SDK.
//
// The build happens in a copy of runner-src/ inside the pack folder, so the
// source folder never gets bin/ or obj/. Needs the .NET 8 SDK (`dotnet`).
/* eslint-disable no-console -- a build script */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** plugins/dotnet/runner-src, found from the pack folder (.cache/playground-packs/stage/dotnet). */
function runnerSource() {
  let dir = resolve(process.cwd());
  for (;;) {
    const candidate = join(dir, 'plugins', 'dotnet', 'runner-src');
    if (existsSync(join(candidate, 'Runner.csproj'))) return candidate;
    const up = dirname(dir);
    if (up === dir)
      throw new Error('Could not find plugins/dotnet/runner-src from ' + process.cwd());
    dir = up;
  }
}

const os = { win32: 'win', darwin: 'osx', linux: 'linux' }[process.platform];
if (!os) throw new Error(`No .NET runtime identifier for ${process.platform}.`);
const rid = `${os}-${process.arch}`;

const dotnetEnv = {
  ...process.env,
  DOTNET_CLI_TELEMETRY_OPTOUT: '1',
  DOTNET_NOLOGO: '1',
  DOTNET_SKIP_FIRST_TIME_EXPERIENCE: '1',
};

let sdks = '';
try {
  sdks = execFileSync('dotnet', ['--list-sdks'], { encoding: 'utf8', env: dotnetEnv });
} catch {
  throw new Error('Building the .NET pack needs the .NET 8 SDK (`dotnet` was not found on PATH).');
}
if (!/^8\./m.test(sdks))
  throw new Error(`Building the .NET pack needs a .NET 8 SDK; dotnet --list-sdks shows:\n${sdks}`);

const build = join(process.cwd(), 'runner-build');
const out = join(process.cwd(), 'pack-data', 'runner');
rmSync(build, { recursive: true, force: true });
rmSync(out, { recursive: true, force: true });
const source = runnerSource();
cpSync(source, build, {
  recursive: true,
  filter: (src) => !/[\\/](bin|obj)([\\/]|$)/.test(src.slice(source.length)),
});
// A pinned SDK feature band would break on CI's newer 8.0 SDKs: use whatever 8.0 SDK is here.
rmSync(join(build, 'global.json'), { force: true });

const started = Date.now();
console.log(
  `dotnet: publishing the C# runner for ${rid} (ReadyToRun; the first build restores NuGet packages)…`,
);
execFileSync(
  'dotnet',
  [
    'publish',
    join(build, 'Runner.csproj'),
    '-c',
    'Release',
    '-r',
    rid,
    '--self-contained',
    'false',
    '-p:PublishReadyToRun=true',
    '-o',
    out,
    '--nologo',
  ],
  { stdio: 'inherit', env: dotnetEnv },
);
rmSync(build, { recursive: true, force: true });

function dirSize(dir) {
  let total = 0;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    total += st.isDirectory() ? dirSize(full) : st.size;
  }
  return total;
}
const sdk = sdks
  .split('\n')
  .filter((l) => /^8\./.test(l))
  .at(-1)
  ?.split(' ')[0];
writeFileSync(
  join(process.cwd(), 'pack-data', 'runner.json'),
  JSON.stringify(
    {
      rid,
      sdk,
      readyToRun: true,
      size: dirSize(out),
      builtIn: `${Math.round((Date.now() - started) / 1000)} s`,
    },
    null,
    2,
  ) + '\n',
);
console.log(
  `dotnet: runner published to pack-data/runner/ (${(dirSize(out) / 1e6).toFixed(1)} MB) in ${Math.round((Date.now() - started) / 1000)} s.`,
);
