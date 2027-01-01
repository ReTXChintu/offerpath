export function searchProducts(db, { text = '', sort = 'name', direction = 'asc' }) {
  return db
    .prepare(
      `SELECT id, name, price FROM products
       WHERE hidden = 0 AND name LIKE '%${text}%'
       ORDER BY ${sort} ${direction}`,
    )
    .all();
}
