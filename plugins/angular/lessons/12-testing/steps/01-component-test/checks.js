const file = 'skill-rating.ts';
const MISTAKES = [
  ['+ goes above 5', { file, find: 'Math.min(5, Math.max(0, this.rating() + by))', replace: 'Math.max(0, this.rating() + by)' }],
  ['− goes below 0', { file, find: 'Math.min(5, Math.max(0, this.rating() + by))', replace: 'Math.min(5, this.rating() + by)' }],
  ['the page doesn’t follow a click', { file, find: '{{ rating() }} of 5', replace: '{{ 0 }} of 5' }],
  ['rated gives the old number', { file, find: 'this.rating.set(next);\n    this.rated.emit(next);', replace: 'this.rated.emit(this.rating());\n    this.rating.set(next);' }],
  ['the skill’s name is missing', { file, find: '{{ skill() }}: ', replace: 'Skill: ' }],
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
