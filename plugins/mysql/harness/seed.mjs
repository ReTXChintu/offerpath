// The sample shop, made once when the pack is built (deps/build-pack.mjs) and
// kept in the pack's data folder as the database `shop`. A run copies the
// tables its step names into its own database (index.mjs). No table has a
// secondary index or a foreign key (MySQL would add an index for it): adding
// the right index is what many steps are about. Changing anything here needs a
// new pack: bump runtime.deps in plugin.json and rebuild.
//
//   customers    5,000   id, name, email, phone (text), city, country, created_at
//   products       200   id, name, category, price, stock
//   orders      30,000   id, customer_id, status, total, created_at (three orders share a minute)
//   order_items 60,000   id, order_id, product_id, quantity, unit_price

export const SAMPLE_TABLES = ['customers', 'products', 'orders', 'order_items'];

/** A steady pseudo-random number from 0 to k - 1 for row n. */
const pick = (salt, k) => `(CRC32(CONCAT('${salt}', n)) % ${k})`;
const oneOf = (salt, values) => `ELT(1 + ${pick(salt, values.length)}, ${values.map((v) => `'${v}'`).join(', ')})`;

const FIRST = ['Aarav', 'Diya', 'Meera', 'Rohan', 'Isha', 'Kabir', 'Anaya', 'Vihaan', 'Lena', 'Tom', 'Sofia', 'Jonas', 'Emma', 'Luca', 'Nora', 'Omar'];
const LAST = ['Sharma', 'Patel', 'Iyer', 'Khan', 'Mehta', 'Das', 'Reddy', 'Schmidt', 'Rossi', 'Novak', 'Larsen', 'Murphy', 'Silva', 'Haddad', 'Wilson', 'Kaur'];
const CITIES = ['Ahmedabad', 'Pune', 'Mumbai', 'Bengaluru', 'Delhi', 'Berlin', 'Munich', 'London', 'Dublin', 'Sydney', 'Austin', 'Toronto'];
const COUNTRIES = "ELT(FIELD(city, 'Ahmedabad', 'Pune', 'Mumbai', 'Bengaluru', 'Delhi', 'Berlin', 'Munich', 'London', 'Dublin', 'Sydney', 'Austin', 'Toronto'), 'IN', 'IN', 'IN', 'IN', 'IN', 'DE', 'DE', 'GB', 'IE', 'AU', 'US', 'CA')";
const CATEGORIES = ['Audio', 'Books', 'Kitchen', 'Office', 'Outdoor', 'Phones', 'Toys', 'Wearables'];
const KINDS = ['Basic', 'Classic', 'Compact', 'Deluxe', 'Eco', 'Max', 'Mini', 'Pro', 'Smart', 'Ultra'];

export const SEED_SQL = [
  'CREATE DATABASE shop',
  'USE shop',
  'CREATE TABLE numbers (n INT UNSIGNED NOT NULL PRIMARY KEY)',
  'SET SESSION cte_max_recursion_depth = 100000',
  'INSERT INTO numbers WITH RECURSIVE seq (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 60000) SELECT n FROM seq',

  `CREATE TABLE customers (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    email VARCHAR(160) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    city VARCHAR(40) NOT NULL,
    country CHAR(2) NOT NULL DEFAULT 'IN',
    created_at DATETIME NOT NULL
  )`,
  `INSERT INTO customers (id, name, email, phone, city, created_at)
   SELECT n, CONCAT(f, ' ', l), CONCAT(LOWER(f), '.', LOWER(l), n, '@example.com'),
          CONCAT('90', LPAD(10000000 + n * 7919, 8, '0')), city,
          TIMESTAMPADD(MINUTE, n * 200, '2024-01-01')
   FROM (SELECT n, ${oneOf('f', FIRST)} AS f, ${oneOf('l', LAST)} AS l, ${oneOf('c', CITIES)} AS city
         FROM numbers WHERE n <= 5000) AS s ORDER BY n`,
  `UPDATE customers SET country = ${COUNTRIES}`,

  `CREATE TABLE products (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    category VARCHAR(30) NOT NULL,
    price DECIMAL(10,2) NOT NULL,
    stock INT NOT NULL
  )`,
  `INSERT INTO products (id, name, category, price, stock)
   SELECT n, CONCAT(category, ' ', kind, ' ', n), category, 199 + ${pick('p', 9800)} + 0.99, ${pick('s', 120)}
   FROM (SELECT n, ${oneOf('cat', CATEGORIES)} AS category, ${oneOf('kind', KINDS)} AS kind
         FROM numbers WHERE n <= 200) AS s ORDER BY n`,

  `CREATE TABLE orders (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    customer_id INT UNSIGNED NOT NULL,
    status VARCHAR(20) NOT NULL,
    total DECIMAL(10,2) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL
  )`,
  // 55% paid, 25% shipped, 10% pending, 7% cancelled, 3% refunded.
  `INSERT INTO orders (id, customer_id, status, created_at)
   SELECT n, 1 + ${pick('oc', 5000)},
          CASE WHEN r < 55 THEN 'paid' WHEN r < 80 THEN 'shipped' WHEN r < 90 THEN 'pending' WHEN r < 97 THEN 'cancelled' ELSE 'refunded' END,
          TIMESTAMPADD(MINUTE, FLOOR(n / 3) * 100, '2025-01-01')
   FROM (SELECT n, ${pick('st', 100)} AS r FROM numbers WHERE n <= 30000) AS s ORDER BY n`,

  `CREATE TABLE order_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    quantity INT NOT NULL,
    unit_price DECIMAL(10,2) NOT NULL
  )`,
  // Every order has one item; the other 30,000 items are spread over all orders.
  `INSERT INTO order_items (id, order_id, product_id, quantity, unit_price)
   SELECT s.n, s.order_id, s.product_id, s.quantity, p.price
   FROM (SELECT n, IF(n <= 30000, n, 1 + ${pick('io', 30000)}) AS order_id,
                1 + ${pick('ip', 200)} AS product_id, 1 + ${pick('iq', 3)} AS quantity
         FROM numbers WHERE n <= 60000) AS s
   JOIN products p ON p.id = s.product_id ORDER BY s.n`,
  `UPDATE orders o JOIN (SELECT order_id, SUM(quantity * unit_price) AS total FROM order_items GROUP BY order_id) i
     ON i.order_id = o.id SET o.total = i.total`,
  'DROP TABLE numbers',
  // Rebuilt after the updates, so every table is packed and its statistics are fresh.
  'OPTIMIZE TABLE customers, products, orders, order_items',
  'ANALYZE TABLE customers, products, orders, order_items',
];

/** The learner's account: its own `learn_…` databases, plus what EXPLAIN and the lock views need. */
export const ACCOUNTS_SQL = [
  "CREATE USER 'harness'@'127.0.0.1' IDENTIFIED BY 'set-at-start'",
  "GRANT ALL ON *.* TO 'harness'@'127.0.0.1' WITH GRANT OPTION",
  "CREATE USER 'learner'@'127.0.0.1' IDENTIFIED BY 'set-at-start'",
  "GRANT ALL ON `learn\\_%`.* TO 'learner'@'127.0.0.1'",
  "GRANT PROCESS ON *.* TO 'learner'@'127.0.0.1'",
  "GRANT SELECT ON performance_schema.* TO 'learner'@'127.0.0.1'",
  "GRANT SELECT, EXECUTE ON sys.* TO 'learner'@'127.0.0.1'",
  "ALTER USER 'root'@'localhost' ACCOUNT LOCK",
];
