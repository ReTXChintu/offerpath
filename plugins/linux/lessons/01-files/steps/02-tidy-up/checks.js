export async function setup(m) {
  await m.put('/home/dev/incoming/package.json', '{ "name": "shop", "version": "2.0.0" }\n');
  await m.put('/home/dev/incoming/src/index.js', "console.log('shop 2');\n");
  await m.put('/home/dev/incoming/.env.example', 'PORT=3000\n');
  await m.put('/home/dev/config/limits.json', '{ "maxOrders": 50 }\n');
  await m.put('/home/dev/config/mail/template.txt', 'Hello!\n');
}

const list = async (m, dir) => (await m.out(`cd ${dir} 2>/dev/null && find . -mindepth 1 -type f | sort`)).split('\n').filter(Boolean);

export default async function check(m, t) {
  const v2 = await list(m, '/home/dev/shop/releases/v2');
  t.ok(
    v2.includes('./package.json') && v2.includes('./src/index.js'),
    'The new version is in ~/shop/releases/v2',
    v2.some((f) => f.startsWith('./incoming/'))
      ? 'The folder incoming itself is in v2. Move what is in it, not the folder.'
      : `~/shop/releases/v2 should have package.json and src/index.js. It has: ${v2.join(', ') || 'nothing'}.`,
  );
  t.ok(v2.includes('./.env.example'), 'The hidden file .env.example came along', 'The file .env.example is not in v2. The pattern * doesn’t match names that start with a dot.');
  const left = await m.out('ls -A /home/dev/incoming 2>/dev/null');
  t.equal(left, '', '~/incoming is empty', `Still in ~/incoming: ${left.split('\n').join(', ')}.`);
  t.equal((await m.stat('/home/dev/shop/shared/logs'))?.type, 'directory', '~/shop/shared/logs is a folder');
  t.equal(await list(m, '/home/dev/shop/shared/config'), ['./limits.json', './mail/template.txt'], '~/shop/shared/config is a full copy of ~/config',
    'The copy should have limits.json and mail/template.txt directly in ~/shop/shared/config. Did the folder end up one level too deep?');
  t.equal(await list(m, '/home/dev/config'), ['./limits.json', './mail/template.txt'], 'The original ~/config is still there');
}
