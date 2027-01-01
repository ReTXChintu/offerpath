export default async function check(ctx, t) {
  const { useJson } = await ctx.load('useJson');
  const http = ctx.http();
  const id = ctx.vue.ref(1);
  const { result, unmount } = await ctx.setup(() => useJson(() => `/api/jobs/${id.value}`));
  const now = () => [result.data.value, result.error.value?.message ?? null, result.loading.value];
  t.equal(http.urls(), ['/api/jobs/1'], 'It loads at once');
  t.equal(now(), [null, null, true], 'While it loads: no data, no error, loading');
  if (!http.open()[0]) return;
  await http.reply(http.open()[0], { title: 'Vue Developer' });
  t.equal(now(), [{ title: 'Vue Developer' }, null, false], 'Then the data is there');
  id.value = 2;
  await ctx.settle();
  t.equal(http.urls().at(-1), '/api/jobs/2', 'A new URL is loaded', 'The getter gives /api/jobs/2 now, and nothing was requested.');
  if (http.all().length < 2) return;
  t.equal(result.loading.value, true, 'loading is true again');
  id.value = 3;
  await ctx.settle();
  const [, second, third] = http.all();
  if (!third) return t.fail('Every new URL is loaded', 'There is no request for /api/jobs/3.');
  t.ok(second.cancelled, 'The older request is cancelled');
  t.equal([result.error.value, result.loading.value], [null, true], 'The cancelled one is no error, and it doesn’t end the loading', `error is ${result.error.value}, loading is ${result.loading.value}, while the new request is still running.`);
  await http.fail(third, 500);
  t.equal(now().slice(1), ['HTTP 500', false], 'A failed answer is an error');
  id.value = 4;
  await ctx.settle();
  t.equal([result.error.value, result.loading.value], [null, true], 'The next load clears the error');
  const last = http.open()[0];
  await unmount();
  t.ok(last?.cancelled, 'The end of the component cancels its request', 'The component is gone, and its request is still running.');

  const plain = await ctx.setup(() => useJson('/api/me'));
  const asRef = await ctx.setup(() => useJson(ctx.vue.ref('/api/you')));
  t.equal(http.urls().slice(-2), ['/api/me', '/api/you'], 'A string and a ref work too');
  await plain.unmount();
  await asRef.unmount();
}
