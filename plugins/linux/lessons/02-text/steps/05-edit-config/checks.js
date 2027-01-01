const BEFORE = `# The port the API listens on. Example:
#PORT=3000
PORT=3000
SUPPORT=help@shop.test
METRICS_PORT=9100
LOG_LEVEL=debug
# LOG_LEVEL=debug prints every query
OLD_LOG_LEVEL=info
`;
const AFTER = BEFORE.replace('\nPORT=3000', '\nPORT=8080').replace('\nLOG_LEVEL=debug', '\nLOG_LEVEL=warn');

export async function setup(m) {
  await m.put('/home/dev/app.env', BEFORE);
}

export default async function check(m, t) {
  const text = await m.read('/home/dev/app.env');
  if (!t.ok(text, 'app.env is still there and has content', 'The file is empty or gone. Reading and writing the same file with > empties it before it is read.')) return;
  const lines = text.split('\n');
  t.ok(lines.includes('PORT=8080'), 'PORT is 8080');
  t.ok(lines.includes('LOG_LEVEL=warn'), 'LOG_LEVEL is warn');
  const want = AFTER.split('\n');
  const at = want.findIndex((l, i) => lines[i] !== l);
  t.equal(text, AFTER, 'Every other line is as it was', at >= 0 ? `Line ${at + 1} should be ${JSON.stringify(want[at])}, but it is ${JSON.stringify(lines[at] ?? '')}.` : 'There are extra lines at the end.');
}
