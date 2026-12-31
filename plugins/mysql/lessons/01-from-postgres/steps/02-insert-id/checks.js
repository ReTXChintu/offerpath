export const tables = ['orders', 'products'];
// Only this step's own items matter: an empty copy is quicker.
export const setup = 'CREATE TABLE order_items LIKE shop.order_items; ALTER TABLE order_items AUTO_INCREMENT = 60001';
export default async function check(ctx, t) {
  const [{ last }] = await ctx.q('SELECT MAX(id) AS last FROM orders');
  const other = await ctx.session('other customer');
  let otherId = null;
  const run = await ctx.run({
    // As soon as the learner's order is in, somebody else orders too.
    async after(r) {
      if (otherId || !/^insert\s+into\s+`?orders`?\b/i.test(r.sql)) return;
      otherId = (await other.q("INSERT INTO orders (customer_id, status, created_at) VALUES (9, 'pending', NOW())")).insertId;
    },
  });
  const mine = await ctx.q('SELECT id, status FROM orders WHERE id > ? AND customer_id = 42', [last]);
  if (!t.equal(mine.length, 1, 'One new order for customer 42, committed', `Another connection sees ${mine.length} new orders for customer 42. Insert one order, and commit the transaction.`)) return;
  t.equal(mine[0].status, 'pending', 'Its status is pending');
  const items = (id) => ctx.q('SELECT product_id, quantity, unit_price FROM order_items WHERE order_id = ?', [id]);
  const wrong = otherId ? await items(otherId) : [];
  t.equal(wrong.length, 0, 'The other customer’s order got none of your items', `${wrong.length} of your items landed on order ${otherId}, which belongs to customer 9: they ordered between your statements. Use the id your own connection made.`);
  const expected = await ctx.q('SELECT id AS product_id, IF(id = 7, 2, 1) AS quantity, price AS unit_price FROM products WHERE id IN (7, 12)');
  t.rows(await items(mine[0].id), expected, 'Your order has 2 × product 7 and 1 × product 12, at today’s prices');
  t.rows(run.rows, expected, 'The last SELECT shows the two items');
}
