const file = 'SaveJob.vue';
const MISTAKES = [
  ['it asks the wrong address', { file, find: '/api/saved/${props.id}', replace: '/api/jobs/${props.id}' }],
  ['it doesn’t send PUT', { file, find: "{ method: 'PUT' }", replace: "{ method: 'GET' }" }],
  ['the button can be clicked while it saves', { file, find: ` :disabled="state === 'saving'"`, replace: '' }],
  ['success says nothing', { file, find: '<p v-if="state === \'saved\'">Saved</p>', replace: '' }],
  ['a 500 counts as success', { file, find: 'if (!response.ok) throw new Error(`HTTP ${response.status}`);', replace: '' }],
  ['a lost connection isn’t reported', { file, find: "} catch {\n    state.value = 'failed';", replace: "} catch (e) {\n    state.value = String(e).includes('HTTP') ? 'failed' : 'idle';" }],
];

export default async function check(ctx, t) {
  const { results, mutants } = await ctx.tests(MISTAKES.map(([, m]) => m));
  if (!results.length) return t.fail('There are tests', 'No test was found. Write them with it(…).');
  for (const r of results) t.ok(!r.error, `Passes: ${r.title}`, r.error && ctx.describe(r.error));
  if (results.some((r) => r.error)) return;
  MISTAKES.forEach(([what], i) =>
    t.ok(mutants[i].some((r) => r.error), `Noticed: ${what}`, `All your tests still pass when ${what}.`),
  );
}
