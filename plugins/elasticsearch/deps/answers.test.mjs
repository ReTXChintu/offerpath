// Other answers to the Elasticsearch plugin's steps: valid alternatives must
// pass, and likely mistakes must fail on the check that is about them.
// (plugins:verify proves the solutions and the starters; this is for
// everything in between.)
//
//   node --test plugins/elasticsearch/deps/answers.test.mjs
//
// With ELASTICSEARCH_URL=http://127.0.0.1:9200 they run against a real server of
// your own instead of the model (every run deletes all its indices).
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pack = existsSync(join(root, 'node_modules'));
const own = { ...console };
let harness;
before(async () => {
  if (!pack) return;
  harness = await import('../harness/index.mjs');
  await harness.prepare({});
  process.setMaxListeners(0);
});
const temp = mkdtempSync(join(tmpdir(), 'es-answers-'));
after(() => rmSync(temp, { recursive: true, force: true }));

const reference = process.env.ELASTICSEARCH_URL;
async function wipe() {
  const all = await (await fetch(`${reference}/_cat/indices?format=json&h=index`)).json();
  for (const { index } of all) if (!index.startsWith('.')) await fetch(`${reference}/${index}`, { method: 'DELETE' });
}
/** Runs a step's checks on `edit(solution)`. The red lines, as one text. */
let n = 0;
async function answer(step, edit) {
  const [lesson, name, variant] = step.split('/');
  const numbered = (dir, id) => join(dir, readdirSync(dir).find((d) => d.slice(3) === id));
  let dir = numbered(join(numbered(join(root, 'lessons'), lesson), 'steps'), name);
  if (variant) dir = numbered(join(dir, 'variants'), variant);
  const solution = readFileSync(join(dir, 'solution.js'), 'utf8').replace(/\r\n/g, '\n');
  const code = typeof edit === 'function' ? edit(solution) : edit;
  if (reference) await wipe();
  const { checks } = await harness.check({
    reference,
    step: { key: step, checks: readFileSync(join(dir, 'checks.js'), 'utf8'), extra: {} }, code, workDir: join(temp, String(++n)) });
  Object.assign(console, own);
  assert.ok(checks.length, 'no checks ran');
  return checks.filter((c) => !c.ok).map((c) => `${c.label}: ${c.message}`).join('\n');
}
const passes = (step, what, edit) => it(`${step}: ${what}`, { skip: !pack }, async () => assert.equal(await answer(step, edit), ''));
const fails = (step, what, edit, why) => it(`${step}: ${what}`, { skip: !pack }, async () => assert.match(await answer(step, edit), why));
const swap = (...pairs) => (s) => {
  let out = s;
  for (const [a, b] of pairs) {
    assert.ok(typeof a === 'string' ? out.includes(a) : a.test(out), `nothing to replace: ${a}`);
    out = out.replace(a, b);
  }
  return out;
};

describe('other right answers', () => {
  passes('inverted-index/build-index', 'match() instead of split(), and a loop for the search', `
export const tokenize = (text) => text.toLowerCase().match(/[\\p{L}\\p{N}]+/gu) ?? [];
export function buildIndex(docs) {
  return docs.reduce((index, d) => {
    for (const w of tokenize(d.text)) index.set(w, (index.get(w) ?? new Map()).set(d.id, (index.get(w)?.get(d.id) ?? 0) + 1));
    return index;
  }, new Map());
}
export function search(index, query) {
  let ids = null;
  for (const w of tokenize(query)) {
    const has = index.get(w) ?? new Map();
    ids = ids === null ? [...has.keys()] : ids.filter((id) => has.has(id));
  }
  return ids ?? [];
}`);
  passes('documents/save-and-read', 'ignoring the 404, and a search-free update', swap(
    [/export async function getProduct[\s\S]*?\n}\n/, "export async function getProduct(client, sku) {\n  const res = await client.get({ index: 'products', id: sku }, { ignore: [404] });\n  return res.found ? res._source : null;\n}\n"]));
  passes('documents/mapping', 'double, long, an English description and a field for dates', swap(["price: { type: 'scaled_float', scaling_factor: 100 }", "price: { type: 'double' }"], ["stock: { type: 'integer' }", "stock: { type: 'long' }"], ["description: { type: 'text' }", "description: { type: 'text', analyzer: 'english' }"], ["released: { type: 'date' }", "released: { type: 'date', format: 'yyyy-MM-dd' }"]));
  passes('analysis/analyzer', 'lower case as a pattern, minimal stems, folding first', swap(["filter: ['lowercase', 'asciifolding', 'english_stems']", "filter: ['asciifolding', 'lowercase', 'english_stems']"], ["language: 'english'", "language: 'minimal_english'"]));
  passes('analysis/synonyms', 'explicit rules in both directions', swap(["synonyms: ['js, javascript', 'k8s, kubernetes', 'ml, machine learning']", "synonyms: ['js => js, javascript', 'javascript => js, javascript', 'k8s, kubernetes', 'ml, machine learning']"]));
  passes('analysis/autocomplete', 'an edge n-gram tokenizer, and minimum_should_match', swap([/filter: \{\n\s+beginnings[\s\S]*?\},\n\s+\},/, "tokenizer: { beginnings: { type: 'edge_ngram', min_gram: 2, max_gram: 15, token_chars: ['letter', 'digit'] } },"], ["tokenizer: 'standard', filter: ['lowercase', 'beginnings']", "tokenizer: 'beginnings', filter: ['lowercase']"], ["operator: 'and'", "minimum_should_match: '100%'"]));
  passes('queries/term-on-text', 'a bool of terms, and match on the keyword', swap(['{ terms: { tags } }', '{ bool: { should: tags.map((x) => ({ term: { tags: x } })) } }'], ['{ term: { brand } }', '{ match: { brand } }']));
  passes('queries/all-the-words', 'combined_fields', swap(["type: 'cross_fields',", ''], ['multi_match', 'combined_fields']));
  passes('queries/all-the-words', 'one query for each word', `
export async function search(client, text) {
  const words = text.split(/\\s+/).filter(Boolean);
  const res = await client.search({ index: 'products', size: 20, query: { bool: {
    should: words.map((w) => ({ multi_match: { query: w, fields: ['name', 'description'] } })),
    minimum_should_match: words.length > 2 ? words.length - 1 : words.length } } });
  return res.hits.hits.map((h) => h._id);
}`);
  passes('queries/filters', 'must_not for the stock, and no must without a text', swap(['filter.push({ range: { stock: { gt: 0 } } })', 'filter.push({ bool: { must_not: { term: { stock: 0 } } } })'], ['must: [text ? { match: { name: text } } : { match_all: {} }]', 'must: text ? { match: { name: text } } : []']));
  passes('queries/typos', 'exact words in should as well, without a phrase boost', swap(['should: [{ match_phrase: { name: { query: text, boost: 3 } } }]', "should: [{ match: { name: { query: text, operator: 'and' } } }, { match_phrase: { name: { query: text, boost: 5 } } }]"]));
  passes('relevance/bm25', 'the formula written another way', swap(['return (k1 + 1) * idf(n, N) * tf;', 'return idf(n, N) * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * length) / averageLength)));']));
  passes('relevance/boosts', 'most_fields', swap(['tie_breaker: 0.3', "type: 'most_fields'"], ['name^3', 'name^5']));
  passes('relevance/boosts', 'two queries in a bool', swap([/multi_match: \{.*\},/, "bool: { should: [{ match: { name: { query: text, boost: 4 } } }, { match: { description: text } }] },"]));
  passes('relevance/popular', 'multiplying with ln2p and a floor', swap([/functions: \[[\s\S]*?boost_mode: 'sum',/, `functions: [
          { weight: 1 },
          { field_value_factor: { field: 'sold', modifier: 'log1p' }, weight: 0.05 },
          { exp: { released: { origin: today, scale: '90d' } }, weight: 0.05 },
        ],
        score_mode: 'sum',
        boost_mode: 'multiply',`]));
  passes('aggregations/facets', 'the average in a bool filter, hits with post_filter only when needed', swap(['post_filter: chosen,', '...(brand ? { post_filter: { bool: { filter: [chosen] } } } : {}),']));
  passes('aggregations/months', 'up to the end of the month by rounding', swap(["{ gte: from, lt: `${to}||+1M`, time_zone: timeZone }", "{ gte: `${from}-01`, lte: `${to}-01||/M`, time_zone: timeZone }"]));
  passes('queries/filters/new-arrivals', 'one bool for each brand, match_all in must', swap(['must_not: [{ terms: { brand: withoutBrands } }]', 'must_not: withoutBrands.map((brand) => ({ term: { brand } }))']));
  passes('aggregations/months', 'empty months added in JavaScript', (s) => s.replace("          extended_bounds: { min: from, max: to },\n", '').replace(/  return res[\s\S]*$/, `  const rows = new Map(res.aggregations.months.buckets.map((b) => [b.key_as_string, b]));
  const out = [];
  for (let d = new Date(from + '-01T00:00:00Z'); d.toISOString().slice(0, 7) <= to; d.setUTCMonth(d.getUTCMonth() + 1)) {
    const month = d.toISOString().slice(0, 7);
    out.push({ month, orders: rows.get(month)?.doc_count ?? 0, revenue: rows.get(month)?.revenue.value ?? 0 });
  }
  return out;
}
`));
  passes('paging/export', 'a tie breaker of its own, and another page size', swap(["sort: [{ created: 'asc' }]", "sort: [{ created: 'asc' }, { id: 'asc' }]"], ['size: 500', 'size: 250']));
  passes('nested/colours', 'ordered by the server', swap(["terms: { field: 'variants.color', size: 100 }", "terms: { field: 'variants.color', size: 100, order: [{ shirts: 'desc' }, { _key: 'asc' }] }"], [/\n\s+\.sort\(.*\)/, '']));
  passes('writes/bulk', 'recursion instead of a loop', `
async function send(client, batch, sleep, attempt, out) {
  if (!batch.length) return;
  const { items } = await client.bulk({ index: 'products', operations: batch.flatMap((p) => [{ index: { _id: p.sku } }, p]) });
  const again = batch.filter((p, i) => {
    const r = items[i].index;
    if (r.status < 300) out.indexed += 1;
    else if (r.status !== 429 || attempt === 5) out.failed.push({ sku: p.sku, reason: r.error.type + ': ' + r.error.reason });
    else return true;
    return false;
  });
  if (again.length) { await sleep(attempt * 100); await send(client, again, sleep, attempt + 1, out); }
}
export async function indexAll(client, products, { batchSize, sleep }) {
  const out = { indexed: 0, failed: [] };
  for (let i = 0; i < products.length; i += batchSize) await send(client, products.slice(i, i + batchSize), sleep, 1, out);
  return out;
}`);
  passes('writes/conflicts', 'a partial update with the numbers', swap(['client.index({', 'client.update({'], ['document: { ...product, reviews, rating }', 'doc: { reviews, rating }']));
  passes('sync/outbox', 'each row by its id, parked at the end', swap(['if (done.length) await db.done(done);', 'await db.done(done);']));
  passes('reindex/alias-swap', 'through the alias, deleting only a new index', swap(["source: { index: old }", "source: { index: 'products' }"], ['client.count({ index: old })', "client.count({ index: 'products' })"]));
  passes('beyond/hybrid', 'one after the other, and an object for the scores', `
export function fuse(lists) {
  const ids = [...new Set(lists.flat())];
  const score = (id) => lists.reduce((n, l) => n + (l.includes(id) ? 1 / (61 + l.indexOf(id)) : 0), 0);
  return ids.sort((a, b) => score(b) - score(a));
}
export async function hybridSearch(client, { text, vector }) {
  const a = await client.search({ index: 'products', query: { match: { name: text } } });
  const b = await client.search({ index: 'products', query: { knn: { field: 'embedding', query_vector: vector, k: 10, num_candidates: 50 } } });
  return fuse([a, b].map((r) => r.hits.hits.map((h) => h._id))).slice(0, 5);
}`);
  passes('project/search', 'another weight, a fixed first letter, no third sort key', swap(["'title^3'", "'title^4'"], ["fuzziness: 'AUTO',", "fuzziness: 'AUTO',\n          prefix_length: 1,"], [", { id: 'asc' }]", ']']));
  passes('project/suggest', 'a prefix query on the normal title', swap(["match: { 'title.suggest': { query: typed, operator: 'and' } }", "match: { 'title.suggest': { query: typed, minimum_should_match: '100%' } }"]));
  passes('project/live-move', 'a second copy of everything', swap(['range: { updated: { gte: since } }', 'match_all: {}']));
  passes('project/live-move', 'a copy before the switch as well', swap(['  await client.indices.updateAliases', '  await copy({ range: { updated: { gte: since } } });\n  await client.indices.updateAliases']));
});

describe('likely mistakes', () => {
  fails('inverted-index/build-index', 'or instead of and', swap(['others.every', 'others.some']), /Two words: only documents with both|One word/);
  fails('documents/save-and-read', 'every error is "not there"', swap(['if (err.statusCode === 404) return null;\n    throw err;', 'return null;']), /An error that is not "not found" is thrown/);
  fails('documents/mapping', 'the postcode as a number', swap(["postcode: { type: 'keyword' }", "postcode: { type: 'integer' }"]), /postcode: 01067 is not 1067/);
  fails('documents/mapping', 'the price without cents', swap(["price: { type: 'scaled_float', scaling_factor: 100 }", "price: { type: 'integer' }"]), /price: cents are not lost/);
  fails('documents/mapping', 'unknown fields ignored', swap(["dynamic: 'strict'", 'dynamic: false']), /A document with an unknown field is refused/);
  fails('analysis/analyzer', 'only the upper case languages', swap(["'C++ => cplusplus', 'c++ => cplusplus'", "'C++ => cplusplus'"]), /"c\+\+" finds only the C\+\+ job/);
  fails('analysis/analyzer', 'stems before lower case', swap(["['lowercase', 'asciifolding', 'english_stems']", "['english_stems', 'asciifolding']"]), /./);
  fails('analysis/synonyms', 'synonyms while storing', swap(["analyzer: 'standard', search_analyzer: 'job_search'", "analyzer: 'job_search'"]), /./);
  fails('analysis/autocomplete', 'n-grams for the search text as well', swap([", search_analyzer: 'standard'", '']), /"mouse" finds mice and no monitors/);
  fails('analysis/autocomplete', 'one word is enough', swap([", operator: 'and'", '']), /"wire keyb"/);
  fails('analysis/autocomplete', 'beginnings up to 5 letters', swap(['max_gram: 15', 'max_gram: 5']), /A long word typed to the end/);
  fails('queries/all-the-words', 'each field on its own', swap(["type: 'cross_fields',", '']), /the other in the description/);
  fails('queries/all-the-words', 'always all words', swap(["minimum_should_match: '2<-1'", "operator: 'and'"]), /With four words, one may be missing/);
  fails('queries/filters', 'filters in must', swap(['must: [text ? { match: { name: text } } : { match_all: {} }],\n        filter,', 'must: [text ? { match: { name: text } } : { match_all: {} }, ...filter],']), /The filters leave the score alone/);
  fails('queries/filters', 'a maximum of 0 forgotten', swap(['maxPrice !== undefined', 'maxPrice']), /A maximum price of 0/);
  fails('queries/filters/new-arrivals', 'the last day cut off', swap(['lte: to', 'lt: to']), /Both days are included/);
  fails('queries/typos', 'typos, but no phrase', swap([/\n\s+should: .*/, '']), /The exact phrase comes first/);
  fails('queries/typos', 'always two edits', swap(["fuzziness: 'AUTO'", 'fuzziness: 2']), /Very short words/);
  fails('relevance/bm25', 'the brackets', swap(['freq / (freq + k1 * (1 - b + b * (length / averageLength)))', 'freq / freq + k1 * (1 - b + b * (length / averageLength))']), /./);
  fails('relevance/boosts', 'no tie breaker', swap([', tie_breaker: 0.3', '']), /The same name twice/);
  fails('relevance/popular', 'multiplying with log1p', swap(["boost_mode: 'sum'", "boost_mode: 'multiply'"], ["{ gauss: { released: { origin: today, scale: '60d' } }, weight: 0.1 },", '']), /Two words beat one, also without a single sale/);
  fails('relevance/popular', 'sales without a brake', swap([", modifier: 'log1p' }, weight: 0.1", ' }']), /Two words beat one|still has the wireless mouse first/);
  fails('aggregations/facets', 'the brand in the query', swap(['query: { match: { name: text } },\n    post_filter: chosen,', 'query: { bool: { must: [{ match: { name: text } }], filter: [chosen] } },']), /But the other brands can still be chosen/);
  fails('aggregations/facets', 'the average of all brands', swap(['        filter: chosen,', '        filter: { match_all: {} },']), /The average price follows the choice/);
  fails('aggregations/facets/cheapest', 'ten categories', swap(['size: 100, ', '']), /categories are there/);
  fails('aggregations/months', 'up to an incomplete date', swap(['lt: `${to}||+1M`', 'lte: to']), /June is complete/);
  fails('aggregations/months', 'no time zone in the filter', swap([", time_zone: timeZone } } }", ' } } }']), /midnight in India/);
  fails('aggregations/months', 'no time zone in the buckets', swap(['          time_zone: timeZone,\n', '']), /./);
  fails('aggregations/months', 'no empty months at the end', swap(['          extended_bounds: { min: from, max: to },\n', '']), /A period without any order still has all its months/);
  fails('paging/export', 'without a point in time', (s) => s.replace(/let \{ id \} = .*/, 'let id;').replace("pit: { id, keep_alive: '1m' }", "index: 'events'").replace('await client.closePointInTime({ id });', '').replace("sort: [{ created: 'asc' }]", "sort: [{ created: 'asc' }, { id: 'asc' }]"), /Every event from the start arrives|Events added later|as they were at the start/);
  fails('paging/export', 'the tie breaker dropped', swap(['after = hits.at(-1).sort;', 'after = [hits.at(-1).sort[0]];']), /Every event from the start arrives/);
  fails('paging/export', 'never closed after an error', (s) => s.replace('if (!hits.length) return count;', 'if (!hits.length) {\n        await client.closePointInTime({ id });\n        return count;\n      }').replace('} finally {\n    await client.closePointInTime({ id });\n  }', '} finally {\n  }'), /And the point in time is closed then, too/);
  fails('nested/cross-match', 'a nested query for each condition', swap([/query: \{\n      nested: \{[\s\S]*?\n      \},\n    \},\n  \}\);/, `query: { bool: { filter: [
      { term: { 'variants.color': color } }, { term: { 'variants.size': size } },
      { range: { 'variants.price': { lte: maxPrice } } }, { range: { 'variants.stock': { gt: 0 } } },
    ].map((query) => ({ nested: { path: 'variants', query } })) } },
  });`]), /Red in L, in stock/);
  fails('nested/colours', 'counting variants', swap(['b.shirts.doc_count', 'b.doc_count']), /2 shirts, although there are 5 red variants/);
  fails('writes/bulk', 'errors ignored', swap(['if (!item.error) indexed++;', 'if (true) indexed++;']), /indexed counts only what was stored/);
  fails('writes/bulk', 'the whole batch again', swap(['batch = again;', 'batch = again.length ? batch : [];']), /Only those are sent again/);
  fails('writes/bulk', 'mapping errors tried again', swap(['item.status === 429 && ', '']), /It was not sent again/);
  fails('writes/conflicts', 'the old calculation sent again', (s) => s.replace("    const res = await client.get({ index: 'products', id: sku });\n", '').replace('  for (let attempt', "  let res = await client.get({ index: 'products', id: sku });\n  for (let attempt").replace('attempt === MAX_TRIES) throw err;', 'attempt === MAX_TRIES) throw err;\n      const { _seq_no, _primary_term } = await client.get({ index: \'products\', id: sku });\n      res = { ...res, _seq_no, _primary_term };'), /nothing is lost/);
  fails('sync/outbox', 'marked before it is stored', swap(['  const res = await client.bulk({', '  await db.done(rows.map((r) => r.id));\n  const res = await client.bulk({']), /the row stays|429: stays/);
  fails('sync/outbox', 'no versions', swap([", version: row.version, version_type: 'external'", '']), /A late event doesn’t bring back the old price/);
  fails('sync/outbox', 'a conflict is parked', swap([' || item.status === 409', '']), /Both are done: the index already knew better/);
  fails('reindex/alias-swap', 'two requests', swap([/await client\.indices\.updateAliases\(\{[\s\S]*?\n    \}\);/, "await client.indices.deleteAlias({ index: old, name: 'products' });\n    await client.indices.putAlias({ index: target, name: 'products' });"]), /A search works at every moment/);
  fails('reindex/alias-swap', 'no check of the count', swap(['before.count !== after.count', 'false']), /When documents are missing, it doesn’t switch/);
  fails('beyond/hybrid', 'scores added in one request', (s) => s.replace(/  const \[words[\s\S]*$/, "  const res = await client.search({ index: 'products', size: 5, query: { match: { name: text } }, knn: { field: 'embedding', query_vector: vector, k: 10, num_candidates: 100 } });\n  return res.hits.hits.map((h) => h._id);\n}\n"), /Words and vectors are two searches/);
  fails('beyond/hybrid', 'places counted from 0', swap(['1 / (60 + i + 1)', '1 / (i + 1)']), /Good places in two lists/);
  fails('project/index', 'synonyms after the stems', swap(["['lowercase', 'asciifolding', 'job_synonyms', 'english_stems']", "['lowercase', 'asciifolding', 'english_stems']"]), /A synonym is missing/);
  fails('project/index', 'suggestions with the normal search analyser', swap([", search_analyzer: 'suggest_search'", '']), /finds nothing that only begins with "re"/);
  fails('project/search', 'the country in the normal filter', swap(['post_filter: inCountry,', ''], ['filter } },', 'filter: [...filter, inCountry] } },']), /The other countries can still be chosen/);
  fails('project/search', 'HTML from strangers', swap(["encoder: 'html',", '']), /The highlight is safe HTML/);
  fails('project/search', 'no second sort key', swap([/sort: .*\n/, '\n']), /the newest comes first/);
  fails('project/search', 'skills counted without the country', swap(['filter: inCountry,\n        aggs', 'filter: { match_all: {} },\n        aggs']), /The skills follow all choices/);
  fails('project/suggest', 'one word is enough', swap([", operator: 'and'", '']), /both words must fit/);
  fails('project/live-move', 'a second copy without versions', swap([", version_type: 'external'", '']), /A change from after the switch is not undone/);
  fails('project/live-move', 'the second copy reads too early', swap(['    await client.indices.refresh({ index: old });\n', '']), /A change from just before the switch is there/);
  fails('project/live-move', 'conflicts end the copy', swap(["      conflicts: 'proceed',\n", '']), /moveJobs runs/);
});
