export async function setup(m) {
  await m.put(
    '/home/dev/run-tests',
    `#!/bin/bash
echo run >> /home/dev/.runs
echo 'ok 1 login'
echo 'FAIL 2 checkout: expected 201, got 500' >&2
echo 'ok 3 search'
echo '1 of 3 tests failed' >&2
exit 1
`,
    { mode: '755' },
  );
}

export default async function check(m, t) {
  t.equal(await m.read('/home/dev/ci.log'), 'ok 1 login\nFAIL 2 checkout: expected 201, got 500\nok 3 search\n1 of 3 tests failed\n', 'ci.log has both streams, in order');
  const word = (await m.read('/home/dev/result.txt'))?.trim();
  t.equal(word, 'failed', 'result.txt says failed', word === 'passed' ? 'The exit code of run-tests is 1. Which command did your test look at?' : undefined);
  t.equal((await m.read('/home/dev/.runs'))?.trim().split('\n').length ?? 0, 1, 'The tests ran once');
}
