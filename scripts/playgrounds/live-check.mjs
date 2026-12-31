// After publishing labs: installs them from the live server with the desktop
// app's own code, into an empty folder, and checks a solution and a starter
// of each (crates/offerpath-playgrounds/tests/live_install.rs).
//
//   node scripts/playgrounds/live-check.mjs http://<server>:50005 c cpp dart
//
// Needs a build of @offerpath/playgrounds.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const [server, ...ids] = process.argv.slice(2);
if (!server || !ids.length) throw new Error('usage: live-check.mjs <server> <plugin id>...');
const files = (name) => `${server}/api/v1/playgrounds/files/${name}`;
const { packs } = JSON.parse(readFileSync(join(REPO, 'plugins', 'packs.json'), 'utf8'));
const { loadPlugin } = await import(
  new URL('../../packages/playgrounds/dist/index.js', import.meta.url)
);

// The version comes from the server's registry, so an update is checked too.
const registry = await (await fetch(files('registry.json'))).json();
const latest = (id) => registry.plugins.find((p) => p.manifest.id === id)?.bundle.file;

const labs = [];
for (const id of ids) {
  const res = await fetch(files(latest(id)));
  if (!res.ok) throw new Error(`${id}: HTTP ${res.status}`);
  const published = await res.json();
  const plugin = loadPlugin(published);
  const step = plugin.lessons.flatMap((l) => l.steps).find((s) => s.kind === 'code');
  const pack = packs[id];
  const build = pack?.builds[`${process.platform}-${process.arch}`];
  if (!build) throw new Error(`${id}: no pack for this computer`);
  labs.push({
    install: {
      pluginId: id,
      version: plugin.manifest.version,
      files: published,
      pack: {
        url: files(build.file),
        file: build.file,
        sha256: build.sha256,
        size: build.size,
        deps: pack.deps,
      },
    },
    step,
  });
}
const dir = mkdtempSync(join(tmpdir(), 'offerpath-live-'));
const list = join(dir, 'labs.json');
writeFileSync(list, JSON.stringify(labs));
const args = ['test', '-p', 'offerpath-playgrounds', '--test', 'live_install'];
const run = spawnSync('cargo', [...args, '--', '--ignored', '--nocapture'], {
  cwd: REPO,
  stdio: 'inherit',
  env: { ...process.env, OFFERPATH_LIVE_LABS: list },
});
rmSync(dir, { recursive: true, force: true });
process.exit(run.status ?? 1);
