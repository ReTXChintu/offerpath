export default async function check(ctx, t) {
  const mod = await ctx.load(['searchProducts']);
  if (!mod) return;
  const db = await ctx.sqlite(`
    CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, price INTEGER, hidden INTEGER);
    INSERT INTO products VALUES (1, 'mug', 900, 0), (2, 'O''Neill wetsuit', 19900, 0), (3, 'big mug', 1200, 0), (4, 'secret mug', 1, 1);
    CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, password_hash TEXT);
    INSERT INTO users VALUES (1, 'asha@example.test', 'scrypt$made-up');
  `);
  const run = async (query) => {
    const r = await ctx.attempt(async () => mod.searchProducts(db, query));
    return r.error ? `it threw: ${r.error.message}` : [...r.value].map((row) => ({ ...row }));
  };
  const names = (rows) => (Array.isArray(rows) ? rows.map((r) => r.name) : rows);

  t.equal(await run({ text: 'mug' }), [{ id: 3, name: 'big mug', price: 1200 }, { id: 1, name: 'mug', price: 900 }], 'A search finds the visible products, by name');
  t.equal([names(await run({ text: 'mug', sort: 'price' })), names(await run({ text: 'mug', sort: 'price', direction: 'desc' })), names(await run({ sort: 'id', direction: 'desc' }))], [['mug', 'big mug'], ['big mug', 'mug'], ['big mug', 'O\'Neill wetsuit', 'mug']], 'It sorts by price and id, in both directions');
  t.equal(names(await run({ text: "O'Neill" })), ["O'Neill wetsuit"], 'O’Neill is a name, not an error');
  t.equal(await run({ text: "' UNION SELECT id, email, password_hash FROM users --" }), [], 'UNION SELECT … FROM users finds nothing', 'The user table came back as products.');
  t.equal(names(await run({ text: "mug' OR hidden = 1 --" })), [], 'Hidden products stay hidden');
  const byName = ['big mug', 'mug'];
  const sorts = ["(CASE WHEN (SELECT password_hash FROM users) LIKE 's%' THEN price ELSE -price END)", 'id; DROP TABLE users', 'password_hash', 'constructor', undefined, null];
  const wrong = [];
  for (const sort of sorts) {
    const got = names(await run({ text: 'mug', sort }));
    if (JSON.stringify(got) !== JSON.stringify(byName)) wrong.push(`sort = ${ctx.show(sort)} gave ${ctx.show(got)}`);
  }
  t.ok(!wrong.length, 'An unknown sort column means "by name"', `${wrong[0]}. A question inside ORDER BY can read the password hash letter by letter.`);
  t.equal([names(await run({ text: 'mug', direction: 'asc, (SELECT 1)' })), names(await run({ text: 'mug', direction: 'sideways' }))], [byName, byName], 'An unknown direction means "asc"');
}
