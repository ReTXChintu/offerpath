export default async function check(ctx, t) {
  const { createJobs } = await ctx.load(['createJobs']);
  await ctx.call('createJobs runs', () => createJobs(ctx.client));
  await ctx.call('Jobs can be saved', () => ctx.fill('jobs', [
    { id: '1', title: 'C++ developer, Zürich' },
    { id: '2', title: 'C# developers in Bern' },
    { id: '3', title: 'C engineer' },
    { id: '4', title: 'Senior Developer (Node.js)' },
    { id: '5', title: 'Database administrators, Zurich' },
  ]));
  const analysed = await ctx.attempt(() => ctx.admin.indices.analyze({ index: 'jobs', field: 'title', text: 'C++ Developers, Zürich' }));
  if (analysed.value) ctx.output('"C++ Developers, Zürich" becomes', analysed.value.tokens.map((x) => x.token));
  const find = async (q, want, label, why) => {
    const r = await ctx.attempt(() => ctx.admin.search({ index: 'jobs', query: { match: { title: q } } }));
    const got = r.error ? [] : ctx.ids(r.value).sort();
    t.ok(!r.error && got.join() === want.join(), label, r.error ? r.message : `A search for "${q}" found ${got.length ? got.map((id) => `#${id}`).join(', ') : 'nothing'}, wanted ${want.map((id) => `#${id}`).join(', ')}. ${why}`);
  };
  await find('c++', ['1'], '"c++" finds only the C++ job', 'The tokenizer drops the plus signs, so C++, C# and C all become "c".');
  await find('C++', ['1'], '"C++" in upper case too', 'The character filter compares exactly: it doesn’t know that C and c are the same.');
  await find('c#', ['2'], '"c#" finds only the C# job', 'The same trick as for C++.');
  await find('C', ['3'], '"C" finds only the C job', 'Plain C is a language of its own.');
  await find('developers', ['1', '2', '4'], '"developers" finds developer and developers', 'Plural and singular need the same stem. The stemmer expects lower case words.');
  await find('administrator', ['5'], '"administrator" finds administrators', 'Plural and singular need the same stem.');
  await find('zurich', ['1', '5'], '"zurich" finds Zürich', 'The accent has to go, in the document and in the search.');
  await find('ZÜRICH', ['1', '5'], '"ZÜRICH" too', 'Upper case and the accent have to go.');
}
