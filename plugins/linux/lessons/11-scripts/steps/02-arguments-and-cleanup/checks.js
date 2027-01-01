export const lab = { file: '/home/dev/archive.sh' };

export async function setup(m) {
  await m.put('/home/dev/site/index.html', '<h1>Shop</h1>\n');
  await m.put('/home/dev/my photos/cat.txt', 'meow\n');
  await m.put('/home/dev/broken/open.txt', 'ok\n');
  await m.put('/home/dev/broken/secret.txt', 'nobody may read this\n', { owner: 'root', mode: '600' });
}

export default async function check(m, t) {
  const temp = () => m.out('ls -A /tmp /var/tmp');
  const before = await temp();
  const left = async (when) => {
    const now = await temp();
    const extra = now.split('\n').filter((l) => !before.split('\n').includes(l));
    t.equal(extra, [], `${when}: no temporary file is left`, `Left behind: ${extra.join(', ')}.`);
  };

  for (const [args, when] of [['', 'Without an argument'], ['a b c', 'With three arguments']]) {
    const r = await m.run(args);
    t.ok(r.code === 2 && /^usage:/im.test(r.err) && !r.out, `${when}: usage on stderr and exit code 2`, `exit code ${r.code}, stdout ${JSON.stringify(r.out.slice(0, 80))}, stderr ${JSON.stringify(r.err.slice(0, 120))}`);
  }
  const none = await m.run('/home/dev/nope');
  t.ok(none.code === 1 && none.err.trim() && !none.out, 'A folder that doesn’t exist: a message on stderr and exit code 1', `exit code ${none.code}, stdout ${JSON.stringify(none.out.slice(0, 80))}, stderr ${JSON.stringify(none.err.slice(0, 120))}`);

  const a = await m.run('/home/dev/site');
  t.ok(a.code === 0 && a.out.trim() === '/home/dev/archive/site.tar.gz', 'It prints only the path of the new file', `exit code ${a.code}, stdout ${JSON.stringify(a.out.slice(0, 200))} ${a.err.slice(0, 160)}`);
  const inside = await m.out('tar -tzf /home/dev/archive/site.tar.gz');
  t.ok(inside.split('\n').map((l) => l.replace(/^\.\//, '')).includes('site/index.html'), 'The archive has the folder in it', `It contains: ${inside.split('\n').join(', ') || 'nothing, or it isn’t there'}`);
  await left('After a good run');

  const b = await m.run("'my photos' '/home/dev/old stuff/2026'", { cwd: '/home/dev' });
  t.ok(b.code === 0 && (await m.out("tar -tzf '/home/dev/old stuff/2026/my photos.tar.gz'")).includes('my photos/cat.txt'), 'Spaces in names, a relative folder and a new target work', `exit code ${b.code}. ${b.err.trim().slice(0, 200)}`);

  const c = await m.run('/home/dev/broken /home/dev/safe');
  t.ok(c.code !== 0, 'When tar fails, the script fails too', 'One file can’t be read, so the archive isn’t complete, but the exit code is 0.');
  t.equal(await m.out('ls -A /home/dev/safe 2>/dev/null'), '', 'Then there is no half-written archive in the target');
  await left('After a failure');
}
