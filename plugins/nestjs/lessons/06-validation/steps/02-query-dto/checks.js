export default async function check(ctx, t) {
  const { AppModule, configure } = ctx.load('AppModule', 'configure');
  const { http } = await ctx.app(AppModule, { setup: configure });
  const get = async (query) => {
    const res = await http.get(`/jobs${query}`);
    return res.status === 200 ? res.body : `status ${res.status}`;
  };
  t.equal(await get('?page=3&limit=10'), { page: 3, limit: 10, skip: 20 }, '?page=3&limit=10 arrives as numbers');
  t.equal(await get(''), { page: 1, limit: 20, skip: 0 }, 'Without a query the defaults are used');
  t.equal(await get('?page=2'), { page: 2, limit: 20, skip: 20 }, 'One of the two may be missing');
  t.equal(await get('?limit=50'), { page: 1, limit: 50, skip: 0 }, 'A limit of 50 is allowed');
  t.status(await http.get('/jobs?limit=51'), 400, 'A limit of 51 is refused');
  t.status(await http.get('/jobs?page=0'), 400, 'Page 0 is refused');
  t.status(await http.get('/jobs?page=abc'), 400, 'Page "abc" is refused');
  t.status(await http.get('/jobs?page=1.5'), 400, 'Page 1.5 is refused');
}
