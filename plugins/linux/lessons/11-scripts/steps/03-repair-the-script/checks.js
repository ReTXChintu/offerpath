export const lab = { file: '/home/dev/clean-releases.sh' };

const scene = async (m, dir, names, current) => {
  await m.sh(`rm -rf '${dir}'; mkdir -p '${dir}'; cd '${dir}'; ${names.map((n) => `mkdir -p '${n}'; echo x > '${n}/app.js'`).join('; ')}; ln -s '${current}' current; echo notes > README.txt`, { user: 'dev' });
  // Folder times say nothing about a release: the newest was copied first.
  await m.sh(`cd '${dir}'; i=0; for n in ${names.map((n) => `'${n}'`).join(' ')}; do i=$((i+1)); touch -d "$i hours ago" "$n"; done`, { user: 'dev' });
};
const list = async (m, dir) => (await m.out(`ls -A '${dir}'`)).split('\n').filter(Boolean).sort();

export default async function check(m, t) {
  const FIVE = ['2026-09-01', '2026-09-20', '2026-10-05', '2026-10-28', '2026-11-06'];
  const D = '/home/dev/releases';

  await scene(m, D, FIVE, '2026-11-06');
  const a = await m.run(D);
  t.equal(await list(m, D), ['2026-10-05', '2026-10-28', '2026-11-06', 'README.txt', 'current'], 'Without a number, the newest three stay', `${a.err.trim().split('\n')[0]} In the folder now: ${(await list(m, D)).join(', ')}.`);

  await scene(m, D, FIVE, '2026-09-01');
  await m.run(`${D} 2`);
  t.equal(await list(m, D), ['2026-09-01', '2026-10-28', '2026-11-06', 'README.txt', 'current'], 'The live release stays, although it is the oldest', `In the folder now: ${(await list(m, D)).join(', ')}.`);

  await scene(m, '/home/dev/my shop', ['2026-10-05', '2026-10-28', '2026-10-28 hotfix', '2026-11-06'], '2026-10-28 hotfix');
  await m.run("'/home/dev/my shop' 1");
  t.equal(await list(m, '/home/dev/my shop'), ['2026-10-28 hotfix', '2026-11-06', 'README.txt', 'current'], 'Names with spaces work', `In the folder now: ${(await list(m, '/home/dev/my shop')).join(', ')}.`);

  await scene(m, D, ['2026-10-28', '2026-11-06'], '2026-11-06');
  const d = await m.run(`${D} 5`);
  t.ok((await list(m, D)).length === 4 && d.code === 0, 'With fewer releases than it should keep, nothing is deleted', `Exit code ${d.code}. In the folder now: ${(await list(m, D)).join(', ')}.`);

  // The dangerous one: run from a folder full of things that look like releases.
  await scene(m, '/home/dev/work', FIVE, '2026-11-06');
  const e = await m.run('/home/dev/typo 1', { cwd: '/home/dev/work' });
  t.equal((await list(m, '/home/dev/work')).length, 7, 'If the folder doesn’t exist, nothing is deleted anywhere', `cd failed, and the script deleted in the folder where it was started. Left there: ${(await list(m, '/home/dev/work')).join(', ')}.`);
  t.ok(e.code !== 0, 'Then the exit code is not 0', 'It says 0, so the caller believes that all is well.');
}
