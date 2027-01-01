// Records what a real Elasticsearch answers to scenarios.mjs, into answers.json:
//
//   node plugins/elasticsearch/deps/reference/record.mjs http://127.0.0.1:9200
//
// (then a scenario's name, or `new` for those without answers, to record only these)
// Only for a throwaway server of your own: it deletes every index before each scenario.
// (9.6.0 was started with xpack.security.enabled=false and xpack.ml.enabled=false.)
import { readFileSync, writeFileSync } from 'node:fs';

import { scenarios } from './scenarios.mjs';

const url = process.argv[2];
const only = process.argv[3];
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url ?? '')) throw new Error('Give the address of a local test server, e.g. http://127.0.0.1:9200');

let pit = '';

async function call([method, path, body]) {
  const ndjson = Array.isArray(body);
  const r = await fetch(url + path, {
    method,
    headers: body === undefined ? {} : { 'content-type': ndjson ? 'application/x-ndjson' : 'application/json' },
    body: body === undefined ? undefined : ndjson ? `${body.map((l) => JSON.stringify(l)).join('\n')}\n` : JSON.stringify(body).replace('"$pit"', JSON.stringify(pit)),
  });
  const text = await r.text();
  let value = text;
  try {
    value = JSON.parse(text);
  } catch {
    /* plain text or nothing */
  }
  if (path.includes('/_pit?') && value.id) pit = value.id;
  return { status: r.status, body: value };
}

const { version } = (await call(['GET', '/'])).body;
const file = new URL('./answers.json', import.meta.url);
const answers = only ? JSON.parse(readFileSync(file, 'utf8')).answers : {};
for (const s of scenarios) {
  if (only === 'new' ? answers[s.name] : only && s.name !== only) continue;
  const all = await call(['GET', '/_cat/indices?format=json&h=index']);
  for (const { index } of all.body) if (!index.startsWith('.')) await call(['DELETE', `/${index}`]);
  answers[s.name] = [];
  for (const c of s.calls) answers[s.name].push(await call(c));
  console.log(`${s.name}: ${s.calls.length} requests`);
}
writeFileSync(file, `{"elasticsearch":${JSON.stringify(version.number)},"answers":{\n${Object.entries(answers).map(([k, v]) => `${JSON.stringify(k)}:[\n${v.map((x) => JSON.stringify(x)).join(',\n')}\n]`).join(',\n')}\n}}\n`);
