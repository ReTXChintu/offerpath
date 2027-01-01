export default async function check(ctx, t) {
  const { suggestTitles } = await ctx.load(['suggestTitles']);
  const { data, wire } = ctx;
  const base = data.jobs();
  const more = ['Developer advocate', 'Developer relations manager', 'Junior developer'].map((title, i) => ({ ...base[0], id: `m-${i}`, title }));
  const jobs = [...base, ...more];
  await ctx.create('jobs', data.jobsIndex, jobs);
  const type = (s) => ctx.call(`Typing "${s}"`, () => suggestTitles(ctx.client, s));
  const want = (test) => {
    const n = {};
    for (const j of jobs) if (test(j.title)) n[j.title] = (n[j.title] ?? 0) + 1;
    return Object.entries(n).map(([title, c]) => ({ title, jobs: c })).sort((a, b) => b.jobs - a.jobs || (a.title < b.title ? -1 : 1)).slice(0, 5);
  };
  t.equal(await type('dev'), want((x) => /\bdev/i.test(x)), '"dev": five different titles, most jobs first');
  t.equal(await type('reac'), want((x) => /\breac/i.test(x)), '"reac": React developer once, with its number of jobs');
  t.equal(await type('DEV reac'), want((x) => x === 'React developer'), '"DEV reac": both words must fit, in any order and case');
  t.equal(await type('gine'), [], '"gine" is no beginning of a word');
  const last = wire.requests.at(-1);
  t.ok(wire.requests.length > 0 && wire.requests.every((r) => r.response?.hits?.hits?.length === 0), 'The answers carry no documents', `The last request returned ${last?.response?.hits?.hits?.length} documents that nobody looks at.`);
  wire.reset();
  t.equal([await type(''), await type('  '), await type('a'), await type('?!')], [[], [], [], []], 'Nothing or one letter: no suggestions');
  t.equal(wire.requests.length, 0, 'And no request for it');
}
