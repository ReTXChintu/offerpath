const log = (m) => m.logs.accessLog({ seed: 21, lines: 600 });

export async function setup(m) {
  await m.put('/home/dev/access.log', log(m).text);
}

export default async function check(m, t) {
  const { rows } = log(m);
  const right = rows.filter((r) => r.status >= 500).length;
  const text = await m.read('/home/dev/errors.txt');
  if (!t.ok(text !== null, 'The file ~/errors.txt exists', 'There is no errors.txt in your home folder.')) return;
  const only500 = rows.filter((r) => r.status === 500).length;
  const got = text.trim();
  t.ok(/^\d+$/.test(got), 'It has one number and nothing else', `It has: ${JSON.stringify(got.slice(0, 120))}`);
  t.equal(got, String(right), 'The number is right',
    Number(got) === only500 ? 'That is the number of 500s. 502, 503 and 504 are server errors too.' : `You have ${got}. Does your pattern also match other parts of a line, such as the number of bytes?`);
  t.equal(await m.read('/home/dev/access.log'), log(m).text, 'The log itself is unchanged');
}
