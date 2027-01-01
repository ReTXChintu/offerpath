export async function setup(m) {
  await m.put(
    '/home/dev/check-stock',
    `#!/bin/bash
echo 'sku,left'
echo 'warning: mug is low (3 left)' >&2
echo 'mug,3'
echo 'cap,140'
echo 'warning: pen is sold out' >&2
echo 'pen,0'
exit 3
`,
    { mode: '755' },
  );
}

export default async function check(m, t) {
  t.equal(await m.read('/home/dev/stock.csv'), 'sku,left\nmug,3\ncap,140\npen,0\n', 'stock.csv has the CSV and nothing else');
  t.equal(await m.read('/home/dev/warnings.txt'), 'warning: mug is low (3 left)\nwarning: pen is sold out\n', 'warnings.txt has the messages and nothing else');
  const code = (await m.read('/home/dev/code.txt'))?.trim();
  t.equal(code, '3', 'code.txt has the exit code',
    code === '0' ? 'It has 0: that is the exit code of another command that ran in between (echo and cat succeed too).' : `code.txt has ${JSON.stringify(code ?? 'nothing')}.`);
}
