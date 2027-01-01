export const lab = { file: '/home/dev/release.sh' };

const scene = (m, { build = true, ok = true } = {}) =>
  m.sh(
    `cd; rm -rf build public; mkdir public; echo old | gzip > public/app.gz; echo 'version 1 published' > public/history.log
${build ? `mkdir build; printf '#!/bin/bash\\necho "part 1"\\n${ok ? 'echo "part 2"' : 'echo "compile: out of memory" >&2; exit 3'}\\n' > build/compile; chmod +x build/compile` : ''}`,
    { user: 'dev' },
  );
const state = async (m) => ({ app: await m.out('zcat /home/dev/public/app.gz'), history: await m.read('/home/dev/public/history.log') });
const OLD = { app: 'old', history: 'version 1 published\n' };

export default async function check(m, t) {
  await scene(m);
  const good = await m.run('', { env: { VERSION: '2' } });
  t.ok(good.code === 0, 'A good build ends with exit code 0', `The exit code is ${good.code}. ${good.err.trim()}`);
  t.equal(await state(m), { app: 'part 1\npart 2', history: 'version 1 published\nversion 2 published\n' }, 'It publishes the app and adds a line to the history');

  const bad = async (name, options, env, why) => {
    await scene(m, options);
    const r = await m.run('', { env });
    t.ok(r.code !== 0, `${name}: it stops with an error`, `The exit code is 0, so nobody would notice. ${why}`);
    const now = await state(m);
    t.ok(now.app === OLD.app && now.history === OLD.history, `${name}: nothing was published`, now.app !== OLD.app ? `app.gz now has: ${JSON.stringify(now.app)}` : 'There is a new line in the history.');
  };
  await bad('The build fails', { ok: false }, { VERSION: '2' }, 'The build is the first part of a pipeline, and gzip, the last part, succeeded.');
  await bad('The folder is missing', { build: false }, { VERSION: '2' }, 'The script went on after cd failed.');
  await bad('VERSION is not set', {}, {}, 'An unset variable is just empty by default.');
}
