const file = 'SkillRating.vue';
const LIMITS = 'Math.min(5, Math.max(0, rating.value + by))';
const MISTAKES = [
  ['+ goes above 5', { file, find: LIMITS, replace: 'Math.max(0, rating.value + by)' }],
  ['− goes below 0', { file, find: LIMITS, replace: 'Math.min(5, rating.value + by)' }],
  ['the page doesn’t follow a click', { file, find: '{{ rating }} of 5', replace: '{{ 0 }} of 5' }],
  ['rated gives the old number', { file, find: "rating.value = next;\n  emit('rated', next);", replace: "emit('rated', rating.value);\n  rating.value = next;" }],
  ['the skill’s name is missing', { file, find: '{{ skill }}: ', replace: 'Skill: ' }],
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
