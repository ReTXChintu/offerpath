// Wrong and alternative answers for the AI lab, run through the real Node
// helper. `plugins:verify` proves that each solution passes and each starter
// fails; this proves that the checks judge behaviour:
//   - the solution with ONE hole in it is red, on the check that is about it;
//   - another correct way to write a step (deps/answers/<lesson>.<step>.ok-*.js) is green.
//
//   node scripts/playgrounds/build-packs.mjs ai --install
//   node --test plugins/ai/deps/answers.test.mjs   (not together with harness.test.mjs: a starting helper clears runs/)
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const repo = join(root, '..', '..');

/** step → [what is wrong, the red check's label, text to find in the solution, its replacement] */
const WRONG = {
  'tokens.fit-history': [['the answer has no room', /limit is window − reply/, 'window - reply - tokens', 'window - tokens'], ['a hole in the middle', /behind the gap/, 'if (left < 0) break;', 'if (left < 0) { left += tokens(turn); continue; }']],
  'calls.first-call': [['no look at the status', /wrong key/, 'if (!res.ok) throw await failure(res);', ''], ['a cut answer looks whole', /hit the limit/, "choices[0].finish_reason === 'length'", 'false']],
  'calls.retry': [['Retry-After is ignored', /asks for 20 seconds/, 'error.retryAfterMs ?? ', ''], ['no jitter', /random\(\) = 0\.5/, 'random() * baseMs', 'baseMs'], ['a 400 is repeated', /not a 400/, '!canGoAway(error) || ', '']],
  'calls.answer-once': [['the claim stays after a failure', /can be tried again/, 'await table.remove(requestId);', ''], ['every error of the table is a duplicate', /database is down/, "if (error.code !== 'DUPLICATE') throw error;", '']],
  'streaming.read-stream': [['half characters', /cuts every 5 bytes/, 'decoder.decode(chunk, { stream: true })', 'decoder.decode(chunk)'], ['a broken stream looks finished', /without \[DONE\]/, "throw Object.assign(new Error('The answer broke off.'), { code: 'BROKEN_OFF' });", '']],
  'streaming.to-browser': [['nobody stops the model', /goes away/, "res.on('close', () => controller.abort());", ''], ['the headers go out too early', /before the first piece/, '  try {\n', '  start();\n  try {\n'], ['no last event', /last event is `done`/, "send('done', {});", '']],
  'structured-output.schema': [['no null for the invoice', /null is accepted/, "['string', 'null']", "'string'"], ['extra fields get in', /nobody asked for/, 'additionalProperties: false', 'additionalProperties: true']],
  'structured-output.repair': [['the errors are not named', /names every error/, "${first.errors.join('\\n')}", 'something is wrong'], ['the bad reply is missing', /bad reply/, "{ role: 'assistant', content: first.text },", '']],
  'prompts.few-shot': [['the date is in the fixed part', /exactly the rules/, "content: rules }", 'content: `${today} ${rules}` }']],
  'prompts.versions': [['placeholders in values are expanded', /arrives exactly/, 'return values[key];', 'return String(values[key]).replace(/\\{\\{(\\w+)\\}\\}/g, (m, k) => values[k] ?? m);'], ['the same test group everywhere', /another test group/, '`${name}:${userId}`', '`${userId}`']],
  'tools.run-tool': [['the user comes from the model', /signed-in user/, 'tool.run(args, { user })', 'tool.run(args, { user: args.user ?? user })'], ['internal errors reach the model', /only "The tool failed\."/, "refuse('The tool failed.')", 'refuse(error.message)']],
  'tools.tool-loop': [['one call after the other', /at the same time/, '...(await Promise.all(toolCalls.map((call) => run(call))))', '...(await toolCalls.reduce(async (list, call) => [...(await list), await run(call)], []))'], ['the last tools run for nobody', /not run any more/, 'if (steps === maxSteps) break;', '']],
  'embeddings.cosine': [['the length counts', /ten times as long/, 'dot / lengths', 'dot'], ['NaN for zeros', /not NaN/, 'lengths === 0 ? 0 : dot / lengths', 'dot / lengths']],
  'embeddings.chunk': [['no overlap', /last sentence of the one before/, 'fits(withOverlap) ? withOverlap : [sentence]', '[sentence]'], ['the owner is lost', /who may see it/, 'heading, tenantId, audience, text', 'heading, text']],
  'embeddings.sync': [['old chunks stay', /left over is removed/, 'await store.remove(gone);', ''], ['remove first', /old version is still complete/, '  const fresh =', '  await store.remove(old.map((r) => r.id));\n  const fresh =']],
  'vector-search.top-k': [['filtered too late', /own best 3/, '    .filter((row) => allowed(row))\n    .map((row) => ({ id: row.id, score: dot(row.vector, query) }))', '    .map((row) => ({ id: row.id, score: dot(row.vector, query), row }))\n    .sort((a, b) => b.score - a.score)\n    .slice(0, k)\n    .filter(({ row }) => allowed(row))\n    .map(({ id, score }) => ({ id, score }))']],
  'vector-search.approximate': [['always one list', /5 lists/, 'nearest(index, query, probes, similarity)', 'nearest(index, query, 1, similarity)']],
  'hybrid-search.fuse': [['no filter on the keywords', /filter is on both/, 'store.keywordSearch(question, { k: CANDIDATES, where })', 'store.keywordSearch(question, { k: CANDIDATES })']],
  'hybrid-search.rerank': [['no timeout', /too slow/, ', signal: AbortSignal.timeout(timeoutMs)', ''], ['a failure reaches the user', /answers 503/, 'console.warn(', 'throw error; console.warn(']],
  'rag.cite': [['invented sources are dropped quietly', /never sent/, 'if (cited.includes(undefined)) return { text: null, sources: [] };\n  return { text, sources: cited.map(', 'return { text, sources: cited.filter(Boolean).map(']],
  'rag.unknown': [['no threshold', /weather/, 'chunk.score >= MIN_SCORE', 'true'], ['an answer from memory', /model’s memory/, 'sources.length === 0 || ', 'text === null || ']],
  'rag.access': [['staff notes for everybody', /never gets the staff notes/, "['customer', ['customer']]", "['customer', ['customer', 'staff']]"], ['an unknown role is a customer', /NO_ACCESS/, '|| !audience) throw', ') throw']],
  'evaluation.recall': [['more than k count', /place 4/, '.slice(0, k)', ''], ['cases without an answer count', /over the five/, 'if (test.relevant.length) results', 'results']],
  'evaluation.grade': [['a broken judge says yes', /not passed/, "{ ...fail(`The judge gave no verdict: ${error.message}`), needsHuman: true }", "{ pass: true, reason: 'no verdict' }"], ['the citation is not checked', /isn’t cited/, 'if (uncited.length)', 'if (false)']],
  'evaluation.gate': [['critical cases drown', /"access" fails/, 'if (critical.length)', 'if (false)'], ['half a run looks good', /stopped half-way/, 'if (missing.length)', 'if (false)']],
  'safety.injection': [['the text is not escaped', /writes <\/document>/, '\\n${escape(text)}\\n', '\\n${text}\\n'], ['the title is not escaped', /in the title/, 'title="${escape(title)}"', 'title="${title}"']],
  'safety.confirm': [['anybody confirms', /Another user/, ' || action.userId !== user.id', ''], ['two clicks, two refunds', /Two clicks/, 'const mine = await pending.take(actionId);', 'const mine = action; await Promise.resolve().then(() => setTimeout(() => pending.take(actionId), 100));'], ['only "write" is asked', /forgot to mark/, "tool.effect === 'read'", "tool.effect !== 'write'"]],
  'safety.safe-output': [['images load', /never loaded/, 'image ? null : safeUrl(address, allowedHosts)', 'image ? safeUrl(address, [...allowedHosts, \'evil.example\']) : safeUrl(address, allowedHosts)'], ['the beginning of the host is enough', /Every other address/, 'allowedHosts.includes(url.host)', 'allowedHosts.some((h) => url.host.startsWith(h))']],
  'safety.redact': [['order numbers disappear', /order number/, 'isCardNumber(digits) ?', 'true ?'], ['capitals make a new person', /Upper and lower/, 'email.toLowerCase()', 'email']],
  'agents.agent': [['circles are not seen', /third time/, 'times >= 3', 'times >= 99'], ['only the output is counted', /sum of input and output/, 'usage.input + usage.output', 'usage.output']],
  'agents.memory': [['the old summary is lost', /old summary/, 'if (summary) lines', 'if (false) lines'], ['a turn is cut', /question stays too/, "recent[border]?.role !== 'user'", 'false']],
  'agents.mcp': [['the id 0 is a notification', /id 0/, "!('id' in message)", '!message.id'], ['a failed tool is a protocol error', /tool throws/, 'return toolText(error.message, true);', 'throw error;']],
  'production.cache': [['other customers read it', /Another customer/, 'e.tenantId === tenantId && ', ''], ['codes are not compared', /E-4013/, '.filter((e) => e.codes === codesIn(text))', '']],
  'production.fallback': [['a 400 goes to the next model', /own mistake/, 'if (OUR_FAULT.includes(error.status)) throw error;', ''], ['it isn’t visible', /says why/, "tried.push({ model, reason: 'rejected' });", '']],
  'production.monitor': [['the text is in the log', /nothing of the question/, 'record({ model, input', 'record({ text: request.messages, model, input'], ['the mean instead of the p95', /p95 is 1900/, 'times[Math.ceil(0.95 * calls) - 1]', 'times.reduce((a, b) => a + b) / calls']],
  'project.knowledge': [['no threshold', /another world/, 'row.score >= MIN_SCORE', 'true'], ['leftovers stay', /2 removed/, 'await store.remove(gone);\n  return { chunks: chunks.length, embedded: fresh.length, removed: gone.length }', 'return { chunks: chunks.length, embedded: fresh.length, removed: 0 }']],
  'project.answers': [['NO_ appears on the screen', /in three pieces/, 'if (sent === 0 && maybeRefusal(text)) continue;', "if (text === 'NO_ANSWER') continue;"], ['invented sources pass', /unsupported/, "cited?.length ? finish('answered', uniqueSources(cited)) : finish('unsupported')", "finish('answered', uniqueSources(cited ?? []))"]],
  'project.evaluate': [['only the answer is searched for leaks', /was retrieved/, 'retrieved.includes(id) || cited', 'cited'], ['critical failures ship', /critical, and nothing ships/, ' && !failures.some((f) => f.critical)', '']],
};

/** lesson.step → its folder, by the names after the numbers; the lesson's id is in lesson.md. */
const folders = new Map();
for (const lesson of readdirSync(join(root, 'lessons'))) {
  const dir = join(root, 'lessons', lesson);
  const id = /^id: (.+)$/m.exec(readFileSync(join(dir, 'lesson.md'), 'utf8'))[1].trim();
  if (!existsSync(join(dir, 'steps'))) continue;
  for (const step of readdirSync(join(dir, 'steps'))) folders.set(`${id}.${step.replace(/^\d+-/, '')}`, join(dir, 'steps', step));
}
const file = (key, name) => readFileSync(join(folders.get(key), name), 'utf8').replaceAll('\r\n', '\n');

describe('answers to the AI lab', { concurrency: 2 }, () => {
  let helper;
  before(async () => {
    const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
    const platform = `${process.platform}-${process.arch}`;
    const pinned = join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, pin.builds[platform].binary);
    helper = await startHelper({ node: existsSync(pinned) ? pinned : process.execPath, roots: [root] });
  });
  after(() => helper.stop());
  const run = (key, code) =>
    helper.run({
      root,
      content: root,
      harness: 'harness/index.mjs',
      timeoutMs: 20_000,
      memoryMb: 256,
      setupTimeoutMs: 60_000,
      step: { id: 's', key, title: key, check: { type: 'script' }, starter: '', solution: '', checks: file(key, 'checks.js'), extra: {} },
      code,
    });
  const red = (r) => r.checks.filter((c) => !c.ok).map((c) => c.label);

  it('has a wrong answer for every step', () => {
    assert.deepEqual([...folders.keys()].filter((key) => !WRONG[key]), []);
  });
  for (const [key, list] of Object.entries(WRONG))
    for (const [name, label, find, replacement] of list)
      it(`${key}: ${name}`, async () => {
        const solution = file(key, 'solution.js');
        assert.ok(solution.includes(find), 'The solution has changed: this text is not in it.');
        const r = await run(key, solution.replace(find, () => replacement));
        assert.ok(red(r).some((l) => label.test(l)), `Red: ${JSON.stringify(red(r))}`);
      });
  for (const name of readdirSync(join(here, 'answers')).filter((n) => n.endsWith('.js'))) {
    const [lesson, step, other] = name.split('.');
    it(`${lesson}.${step}: another right answer (${other.slice(3)})`, async () => {
      const r = await run(`${lesson}.${step}`, readFileSync(join(here, 'answers', name), 'utf8'));
      assert.deepEqual(red(r), []);
      assert.equal(r.passed, true);
    });
  }
});
