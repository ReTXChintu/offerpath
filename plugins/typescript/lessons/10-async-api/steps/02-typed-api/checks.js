export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  t.ok(!uses(ctx.source, /\bany\b/), 'No `any`', 'Use the FetchJson type and ApiUser instead of any.');
  const mod = loadTs(ctx, t, ['getActiveUsers']);
  if (!mod) return;
  const urls = [];
  const fetchJson = async (url) => {
    urls.push(url);
    return { data: [
      { id: 1, full_name: 'Asha Rao', is_active: true },
      { id: 2, full_name: 'Ravi Kumar', is_active: false },
      { id: 3, full_name: 'Meera Shah', is_active: true },
    ] };
  };
  const r = await attemptAsync(() => mod.getActiveUsers(fetchJson));
  if (r.error) t.fail('Returns the active users, mapped', `It threw: ${r.error.message}`);
  else eq(t, r.value, [{ id: 1, name: 'Asha Rao', active: true }, { id: 3, name: 'Meera Shah', active: true }], 'Returns the active users, mapped');
  eq(t, urls, ['/api/users'], 'It calls /api/users once');
  await typeTest(ctx, t, 'It returns Promise<User[]>', `
declare const __f: FetchJson;
const __p: Promise<User[]> = getActiveUsers(__f);
// @ts-expect-error
const __q: Promise<string[]> = getActiveUsers(__f);
`, 'Give getActiveUsers the Promise of User array return type.');
}
