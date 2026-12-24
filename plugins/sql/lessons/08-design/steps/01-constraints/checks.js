// State check for "Constraints: PK, FK, UNIQUE, CHECK, NOT NULL", converted from the SQL playground's lessons/checks.js.
// It runs after your SQL, on a fresh copy of the sample database.

export default async function check(ctx, t) {
  const verdict = await (async function ({ q, db }) {
      if (!(await tableExists(q, 'reviews'))) return fail('Table "reviews" does not exist.');
      const pk = await q(`SELECT 1 FROM pg_constraint WHERE conrelid = 'reviews'::regclass AND contype = 'p'`);
      if (!pk.length) return fail('reviews needs a PRIMARY KEY on id.');
      await db.exec('BEGIN');
      try {
        const good = await tryStmt(db, `INSERT INTO reviews (product_id, customer_id, rating, body) VALUES (200, 1, 5, 'Great')`);
        if (good) return fail('A valid review (product 200, customer 1, rating 5) was rejected: ' + good.message);
        const idOk = await q(`SELECT id FROM reviews WHERE product_id = 200 AND customer_id = 1`);
        if (!idOk.length || idOk[0].id === null) return fail('The id was not generated automatically. Use GENERATED ALWAYS AS IDENTITY (or SERIAL).');
        const probes = [
          [`INSERT INTO reviews (product_id, customer_id, rating) VALUES (200, 2, 6)`, 'a rating of 6 was accepted: add CHECK (rating BETWEEN 1 AND 5)'],
          [`INSERT INTO reviews (product_id, customer_id, rating) VALUES (200, 2, 0)`, 'a rating of 0 was accepted: add CHECK (rating BETWEEN 1 AND 5)'],
          [`INSERT INTO reviews (product_id, customer_id, rating) VALUES (200, 3, NULL)`, 'a NULL rating was accepted: add NOT NULL'],
          [`INSERT INTO reviews (product_id, customer_id, rating) VALUES (NULL, 3, 4)`, 'a NULL product_id was accepted: add NOT NULL'],
          [`INSERT INTO reviews (product_id, customer_id, rating) VALUES (200, NULL, 4)`, 'a NULL customer_id was accepted: add NOT NULL'],
          [`INSERT INTO reviews (product_id, customer_id, rating) VALUES (999999, 3, 4)`, 'a review for product 999999 (does not exist) was accepted: add REFERENCES products(id)'],
          [`INSERT INTO reviews (product_id, customer_id, rating) VALUES (200, 999999, 4)`, 'a review by customer 999999 (does not exist) was accepted: add REFERENCES customers(id)'],
          [`INSERT INTO reviews (product_id, customer_id, rating) VALUES (200, 1, 3)`, 'customer 1 could review product 200 twice: add UNIQUE (product_id, customer_id)'],
        ];
        for (const [stmt, msg] of probes) {
          if (!(await tryStmt(db, stmt))) return fail('Not strict enough: ' + msg + '.');
        }
        const del = await tryStmt(db, 'DELETE FROM products WHERE id = 200');
        if (del) return fail('Deleting product 200 failed because of its review: use ON DELETE CASCADE on product_id. (' + del.message + ')');
        const gone = await q('SELECT COUNT(*) AS n FROM reviews WHERE product_id = 200');
        if (Number(gone[0].n) !== 0) return fail('Product 200 was deleted but its review stayed. Use ON DELETE CASCADE.');
        return pass('Correct! Good rows go in; bad ratings, NULLs, unknown products/customers and double reviews are rejected; deleting a product removes its reviews.');
      } finally {
        await db.exec('ROLLBACK');
      }
    })(ctx);
  t.verdict(verdict, "Constraints: PK, FK, UNIQUE, CHECK, NOT NULL");
}
