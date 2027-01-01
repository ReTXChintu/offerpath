const JOBS = [
  { id: 7, title: 'Vue Developer' },
  { id: 8, title: 'Tech Lead' },
  { id: 9, title: 'Go Developer' },
];

export default async function check(ctx, t) {
  const { PagedList } = await ctx.load('PagedList');
  const view = await ctx.host(
    '<PagedList :items="jobs"><template #item="{ item, position }"><b>{{ position }}. {{ item?.title }}</b></template></PagedList>',
    { components: { PagedList }, state: { jobs: JOBS } },
  );
  t.equal(view.texts('li b'), ['1. Vue Developer', '2. Tech Lead'], 'The first page has two jobs, drawn by the parent');
  t.equal([view.el('.previous')?.disabled, view.el('.next')?.disabled], [true, false], 'On the first page only Next works');
  await view.click('.next');
  t.equal(view.texts('li b'), ['3. Go Developer'], 'The second page counts on from 3');
  t.equal([view.el('.previous')?.disabled, view.el('.next')?.disabled], [false, true], 'On the last page only Previous works');
  await view.click('.previous');
  t.equal(view.texts('li b').length, 2, 'And back again');

  const people = await ctx.host(
    '<PagedList :items="people" :per-page="1"><template #item="{ item }">{{ item?.name }}</template></PagedList>',
    { components: { PagedList }, state: { people: [{ id: 1, name: 'Asha' }, { id: 2, name: 'Ravi' }] } },
  );
  t.equal(people.texts('li'), ['Asha'], 'Another parent draws people, one per page');
  const none = await ctx.host('<PagedList :items="[]" />', { components: { PagedList } });
  t.equal(none.text(), 'Nothing here', 'Without items it says Nothing here');
  const own = await ctx.host('<PagedList :items="[]"><template #empty>No jobs yet</template></PagedList>', { components: { PagedList } });
  t.equal(own.text(), 'No jobs yet', 'Unless the parent has better words');
}
