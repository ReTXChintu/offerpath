const FILE = '/etc/shop-api/secrets.env';

export async function setup(m) {
  await m.put(FILE, 'DATABASE_PASSWORD=not-a-real-one\n', { mode: '600', owner: 'root' });
}

export default async function check(m, t) {
  const can = async (user, what) => (await m.sh(`runuser -u ${user} -- test -${what} ${FILE}`)).code === 0;
  const s = await m.stat(FILE);
  if (!t.ok(s, 'The file is still there')) return;
  t.ok(await can('shop', 'r'), 'The service’s user shop can read it', `It can’t. The file is ${s.owner}:${s.group} with the mode ${s.mode}.`);
  t.ok(!(await can('shop', 'w')), 'shop can’t change it', 'The service can write to its own secrets. Reading is enough.');
  t.ok(s.owner === 'root' && /^6/.test(s.mode), 'root is the owner and can read and write', `The owner is ${s.owner}, the mode is ${s.mode}.`);
  t.ok(!(await can('nobody', 'r')) && !(await can('deploy', 'r')), 'No other user can read it', `The mode ${s.mode} (owner ${s.owner}, group ${s.group}) lets others read the password.`);
  t.equal(await m.read(FILE), 'DATABASE_PASSWORD=not-a-real-one\n', 'Its content is unchanged');
}
