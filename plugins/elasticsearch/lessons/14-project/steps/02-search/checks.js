export default async function check(ctx, t) {
  const { searchJobs } = await ctx.load(['searchJobs']);
  const { data, wire } = ctx;
  const jobs = [...data.jobs(), { ...data.jobs(1)[0], id: 'evil', title: 'Widget maker', country: 'Canada', skills: ['HTML'], description: 'Write <img src=x onerror=alert(1)> widgets & more. We pay well.' }];
  await ctx.create('jobs', data.jobsIndex, jobs);
  const run = async (o) => {
    const r = await ctx.call(`searchJobs(${ctx.show(o)})`, () => searchJobs(ctx.client, o));
    if (r && Array.isArray(r.jobs) && Array.isArray(r.facets?.countries) && Array.isArray(r.facets?.skills)) return r;
    t.fail('The result has total, jobs and facets', `It returned ${ctx.show(r)}.`);
    throw new Error('the result has another shape');
  };
  const count = (list, f) => {
    const n = {};
    for (const j of list) for (const v of [].concat(f(j))) n[v] = (n[v] ?? 0) + 1;
    return Object.entries(n).map(([value, c]) => ({ value, count: c })).sort((a, b) => b.count - a.count || (a.value < b.value ? -1 : 1));
  };
  const newest = (list) => [...list].sort((a, b) => (a.posted < b.posted ? 1 : a.posted > b.posted ? -1 : 0));

  wire.reset();
  const react = await run({ text: 'react developer' });
  t.equal(wire.requests.length, 1, 'One request');
  const fit = jobs.filter((j) => j.title === 'React developer');
  t.equal([react.total, react.jobs.length], [fit.length, 10], '"react developer": all of them, 10 on the page');
  t.equal(react.jobs.map((j) => j.id), newest(fit).slice(0, 10).map((j) => j.id), 'With equal scores, the newest comes first');
  const two = await run({ text: 'react developer', page: 2 });
  t.equal(two.jobs.map((j) => j.id), newest(fit).slice(10, 20).map((j) => j.id), 'Page 2 goes on where page 1 ended');
  t.equal((await run({ text: 'raect develper' })).total, fit.length, 'Typos are forgiven');
  const kafka = await run({ text: 'events design' });
  t.equal(kafka.total, jobs.filter((j) => /design, /.test(j.description) || /from design/.test(j.description)).length, 'Words in the description count, too');
  t.ok(kafka.jobs[0]?.highlight?.includes('<mark>events</mark>') && kafka.jobs[0].highlight.includes('<mark>design</mark>'), 'And they are marked', `highlight is ${ctx.show(kafka.jobs[0]?.highlight)}.`);
  const lead = await run({ text: 'engineering' });
  t.equal(lead.jobs[0]?.highlight, null, 'No match in the description: null');
  const evil = await run({ text: 'widgets' });
  const html = evil.jobs.find((j) => j.id === 'evil')?.highlight ?? '';
  t.ok(html.includes('<mark>widgets</mark>') && !html.includes('<img'), 'The highlight is safe HTML', `highlight is ${ctx.show(html)}. In a browser, that runs the code of a stranger.`);

  const all = await run({});
  t.equal([all.total, all.jobs.map((j) => j.id)], [jobs.length, newest(jobs).slice(0, 10).map((j) => j.id)], 'Without anything: all jobs, the newest first');

  const options = { skills: ['Node.js', 'TypeScript'], remote: true, minSalary: 60_000 };
  const others = jobs.filter((j) => j.remote && j.salary_max >= 60_000 && options.skills.every((s) => j.skills.includes(s)));
  const some = await run(options);
  t.equal(some.total, others.length, 'Skills (all of them), remote and the salary limit the list');
  const country = others.map((j) => j.country).sort().at(-1);
  const there = others.filter((j) => j.country === country);
  const chosen = await run({ ...options, country });
  t.equal([chosen.total, chosen.jobs.map((j) => j.id).sort()], [there.length, newest(there).slice(0, 10).map((j) => j.id).sort()], `In ${country}: only jobs from there`);
  t.equal(chosen.facets.countries, count(others, (j) => j.country), 'The other countries can still be chosen', 'The list of countries must follow all choices except the country.');
  t.equal(chosen.facets.skills, count(there, (j) => j.skills), 'The skills follow all choices, the country too', `The skills should be counted over the ${there.length} jobs in ${country}.`);
}
