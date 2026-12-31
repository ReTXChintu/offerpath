const COLUMNS = ['name', 'price', 'id'];

export function searchProducts(db, { text = '', sort = 'name', direction = 'asc' }) {
  // A name can't be a parameter, so it comes from our own list.
  const column = COLUMNS.includes(sort) ? sort : 'name';
  const order = direction === 'desc' ? 'DESC' : 'ASC';
  return db
    .prepare(
      `SELECT id, name, price FROM products
       WHERE hidden = 0 AND name LIKE ?
       ORDER BY ${column} ${order}`,
    )
    .all(`%${text}%`);
}
