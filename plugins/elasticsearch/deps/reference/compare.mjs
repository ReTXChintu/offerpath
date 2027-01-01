// Runs scenarios.mjs on the model and compares the answers with the recorded
// ones (answers.json):
//
//   node plugins/elasticsearch/deps/reference/compare.mjs [part of a scenario's name]
//
// Not compared: times, ids the server makes up, node names, and the chain of
// caused_by. Numbers may differ in the 6th digit.
import { readFileSync } from 'node:fs';

import { createCluster } from '../../harness/engine/cluster.mjs';
import { scenarios } from './scenarios.mjs';

export const recorded = JSON.parse(readFileSync(new URL('./answers.json', import.meta.url), 'utf8')).answers;

const IGNORE = new Set(['took', 'index_uuid', 'uuid', 'creation_date', '_node', 'node', 'nodes', 'allocation_id', 'relocation_failure_info', 'relocating_node', 'caused_by', 'cluster_name', 'cluster_uuid', 'pit_id']);
function clean(v, key) {
  if (Array.isArray(v)) return v.map((x) => clean(x));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => !IGNORE.has(k)).map(([k, x]) => [k, clean(x, k)]));
  return typeof v === 'string' && key === 'reason' ? v.replace(/\/[\w-]{22}\]/g, '/…]') : v;
}
/** Every place where two values differ, as text. */
export function differences(got, want, path = '') {
  if (typeof got === 'number' && typeof want === 'number') return Math.abs(got - want) <= 2e-6 * Math.max(1, Math.abs(want)) ? [] : [`${path}: ${got} instead of ${want}`];
  if (got && want && typeof got === 'object' && typeof want === 'object' && Array.isArray(got) === Array.isArray(want))
    return [...new Set([...Object.keys(want), ...Object.keys(got)])].flatMap((k) => differences(got[k], want[k], `${path}/${k}`));
  return got === want ? [] : [`${path}: ${JSON.stringify(got)?.slice(0, 200)} instead of ${JSON.stringify(want)?.slice(0, 200)}`];
}

/** One scenario on a fresh model: per request what differs, or why it was refused. */
export async function replay(scenario) {
  const cluster = createCluster();
  const out = [];
  let pit = '';
  for (const [i, [method, path, body]] of scenario.calls.entries()) {
    const url = new URL(path, 'http://x');
    const text = body === undefined ? '' : Array.isArray(body) ? `${body.map((l) => JSON.stringify(l)).join('\n')}\n` : JSON.stringify(body).replace('"$pit"', JSON.stringify(pit));
    let r;
    try {
      r = await cluster.handle({ method, path: url.pathname, query: Object.fromEntries(url.searchParams), text });
    } catch (e) {
      r = { status: 'crash', body: e.stack.split('\n').slice(0, 3).join(' ') };
    }
    if (r.body?.id && path.includes('/_pit?')) pit = r.body.id;
    const refused = r.body?.error?.type === 'not_in_this_lab' ? r.body.error.reason : undefined;
    const got = JSON.parse(JSON.stringify({ status: r.status, body: method === 'HEAD' ? '' : r.body }));
    out.push({ i, method, path, body, refused, diff: refused ? [] : differences(clean(got), clean(recorded[scenario.name]?.[i])) });
  }
  cluster.close();
  return out;
}

if (process.argv[1]?.endsWith('compare.mjs')) {
  const n = { same: 0, refused: 0, different: 0 };
  for (const s of scenarios) {
    if (!s.name.includes(process.argv[2] ?? '')) continue;
    for (const r of await replay(s)) {
      n[r.refused ? 'refused' : r.diff.length ? 'different' : 'same']++;
      if (r.refused) console.log(`~ ${s.name} #${r.i}: ${r.refused}`);
      else if (r.diff.length) console.log(`✗ ${s.name} #${r.i} ${r.method} ${r.path} ${JSON.stringify(r.body ?? '').slice(0, 160)}\n    ${r.diff.slice(0, 4).join('\n    ')}${r.diff.length > 4 ? `\n    … ${r.diff.length - 4} more` : ''}`);
    }
  }
  console.log(`${n.same} the same, ${n.refused} refused, ${n.different} different`);
}
