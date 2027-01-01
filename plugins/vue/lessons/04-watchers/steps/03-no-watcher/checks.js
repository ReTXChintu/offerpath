export default async function check(ctx, t) {
  const { usePicks } = await ctx.load('usePicks');
  const { ref } = ctx.vue;
  const jobs = ref([
    { id: 1, title: 'Vue Developer', picked: false },
    { id: 2, title: 'Tech Lead', picked: true },
  ]);
  const { result } = await ctx.setup(() => usePicks(jobs));
  const now = () => [result.count.value, result.allPicked.value];
  t.equal(now(), [1, false], 'One of two is picked');
  jobs.value[0].picked = true;
  t.equal(now(), [2, true], 'Right after the second pick, both values are right', `Both jobs are picked, and in the same moment count is ${result.count.value} and allPicked is ${result.allPicked.value}.`);
  jobs.value[1].picked = false;
  t.equal(now(), [1, false], 'And right after a job is dropped');
  await ctx.settle();
  t.equal(jobs.value.map((j) => j.picked), [true, false], 'Dropping one job leaves the other picked', 'The other pick changed too: something writes back to the list.');
  result.allPicked.value = true;
  await ctx.settle();
  t.equal([jobs.value.map((j) => j.picked), ...now()], [[true, true], 2, true], 'allPicked = true picks all');
  result.allPicked.value = false;
  await ctx.settle();
  t.equal([jobs.value.map((j) => j.picked), ...now()], [[false, false], 0, false], 'allPicked = false picks none');
  jobs.value = [];
  t.equal(now(), [0, false], 'Without jobs, not all are picked');
}
