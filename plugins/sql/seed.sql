-- Seed data for the SQL playground. Deterministic: setseed() fixes random().
-- Built once, then cached as data/seed.tar.gz.

SELECT setseed(0.42);

CREATE TABLE categories (
  id   SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE products (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  category_id INT REFERENCES categories(id),
  price       NUMERIC(10,2) NOT NULL CHECK (price > 0),
  stock       INT NOT NULL DEFAULT 0,
  description TEXT,
  attrs       JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE customers (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  email       TEXT NOT NULL UNIQUE,
  city        TEXT,
  phone       TEXT,
  signup_date DATE NOT NULL
);

CREATE TABLE orders (
  id          SERIAL PRIMARY KEY,
  customer_id INT NOT NULL,          -- FK added after the bulk load
  status      TEXT NOT NULL CHECK (status IN ('pending','paid','shipped','cancelled')),
  created_at  TIMESTAMP NOT NULL,
  total       NUMERIC(10,2) NOT NULL DEFAULT 0,
  metadata    JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE order_items (
  order_id   INT NOT NULL,           -- FK (ON DELETE CASCADE) added after the bulk load
  product_id INT NOT NULL,           -- FK added after the bulk load
  quantity   INT NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10,2) NOT NULL,
  PRIMARY KEY (order_id, product_id)
);

CREATE TABLE employees (
  id         INT PRIMARY KEY,
  name       TEXT NOT NULL,
  department TEXT NOT NULL,
  salary     INT NOT NULL,
  manager_id INT REFERENCES employees(id),
  hired_on   DATE NOT NULL
);

CREATE TABLE accounts (
  id      INT PRIMARY KEY,
  owner   TEXT NOT NULL,
  balance NUMERIC(12,2) NOT NULL CHECK (balance >= 0)
);

CREATE TABLE page_views (
  page  TEXT PRIMARY KEY,
  views INT NOT NULL
);

CREATE TABLE newsletter (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL,
  subscribed_at DATE NOT NULL
);

CREATE TABLE logins (
  user_id    INT NOT NULL,
  login_date DATE NOT NULL,
  PRIMARY KEY (user_id, login_date)
);

CREATE TABLE flat_enrollments (
  student_name  TEXT NOT NULL,
  student_email TEXT NOT NULL,
  course_title  TEXT NOT NULL,
  teacher       TEXT NOT NULL
);

-- ---------- small hand-written tables ----------

INSERT INTO categories (name) VALUES
  ('Electronics'), ('Books'), ('Home'), ('Sports'),
  ('Toys'), ('Clothing'), ('Beauty'), ('Grocery'), ('Garden');  -- Garden has no products

INSERT INTO employees (id, name, department, salary, manager_id, hired_on) VALUES
  (1,  'Anita Rao',      'Management',  250000, NULL, '2015-01-10'),
  (2,  'Vikram Shah',    'Engineering', 200000, 1,    '2016-03-01'),
  (3,  'Neha Kapoor',    'Finance',     180000, 1,    '2016-07-15'),
  (4,  'Rahul Mehta',    'Sales',       170000, 1,    '2017-02-20'),
  (5,  'Priya Nair',     'Engineering', 150000, 2,    '2018-05-11'),
  (6,  'Arjun Das',      'Engineering', 150000, 2,    '2018-09-03'),
  (7,  'Sara Khan',      'Engineering', 120000, 5,    '2019-01-14'),
  (8,  'Karan Singh',    'Engineering', 160000, 5,    '2019-06-30'),
  (9,  'Meera Iyer',     'Engineering',  95000, 6,    '2020-02-17'),
  (10, 'Rohan Gupta',    'Engineering',  95000, 6,    '2021-08-09'),
  (11, 'Divya Joshi',    'Engineering',  80000, 7,    '2022-04-01'),
  (12, 'Imran Sheikh',   'Finance',     110000, 3,    '2018-11-21'),
  (13, 'Pooja Verma',    'Finance',      90000, 12,   '2020-10-05'),
  (14, 'Aditya Kulkarni','Finance',      90000, 12,   '2021-01-25'),
  (15, 'Sneha Pillai',   'Sales',        95000, 4,    '2019-03-18'),
  (16, 'Manish Yadav',   'Sales',        85000, 4,    '2020-07-07'),
  (17, 'Tanvi Bose',     'Sales',        99000, 15,   '2021-12-13'),
  (18, 'Farhan Ali',     'Sales',        70000, 15,   '2022-09-19'),
  (19, 'Kavya Reddy',    'Sales',        70000, 16,   '2023-02-27'),
  (20, 'Nikhil Jain',    'Support',      60000, 4,    '2023-06-12');

INSERT INTO accounts (id, owner, balance) VALUES
  (1, 'Asha', 1000.00), (2, 'Ravi', 500.00), (3, 'Meera', 0.00);

INSERT INTO page_views (page, views) VALUES ('/home', 10), ('/pricing', 3);

INSERT INTO newsletter (email, subscribed_at) VALUES
  ('asha@example.com',  '2026-01-02'),
  ('ravi@example.com',  '2026-01-03'),
  ('Asha@Example.com',  '2026-01-05'),
  ('meera@example.com', '2026-01-06'),
  ('ravi@example.com',  '2026-01-09'),
  ('john@example.com',  '2026-01-10'),
  ('asha@example.com',  '2026-02-01'),
  ('lena@example.com',  '2026-02-03'),
  ('JOHN@example.com',  '2026-02-04'),
  ('omar@example.com',  '2026-02-08');

INSERT INTO logins (user_id, login_date) VALUES
  (1,'2026-03-01'),(1,'2026-03-02'),(1,'2026-03-03'),(1,'2026-03-05'),(1,'2026-03-06'),
  (2,'2026-03-01'),(2,'2026-03-03'),(2,'2026-03-04'),(2,'2026-03-05'),(2,'2026-03-06'),(2,'2026-03-10'),
  (3,'2026-03-02'),
  (4,'2026-03-07'),(4,'2026-03-08');

INSERT INTO flat_enrollments (student_name, student_email, course_title, teacher) VALUES
  ('Asha',  'asha@uni.test',  'Databases',  'Dr. Rao'),
  ('Asha',  'asha@uni.test',  'Networks',   'Dr. Iyer'),
  ('Ravi',  'ravi@uni.test',  'Databases',  'Dr. Rao'),
  ('Ravi',  'ravi@uni.test',  'Algorithms', 'Dr. Sen'),
  ('Meera', 'meera@uni.test', 'Algorithms', 'Dr. Sen'),
  ('Meera', 'meera@uni.test', 'Networks',   'Dr. Iyer'),
  ('Meera', 'meera@uni.test', 'Databases',  'Dr. Rao');

-- ---------- products: 200 (5 without a category, 10 never ordered) ----------

INSERT INTO products (name, category_id, price, stock, description, attrs)
SELECT
  (ARRAY['Classic','Smart','Eco','Pro','Mini','Ultra','Daily','Prime','Fresh','Royal'])[1 + g % 10]
    || ' ' ||
  (CASE c
     WHEN 1 THEN (ARRAY['Headphones','Speaker','Charger','Keyboard','Mouse','Webcam','Tablet','Smartwatch'])[1 + (g / 8) % 8]
     WHEN 2 THEN (ARRAY['Novel','Cookbook','Atlas','Notebook','Comic','Guide','Dictionary','Planner'])[1 + (g / 8) % 8]
     WHEN 3 THEN (ARRAY['Lamp','Mug','Pillow','Blanket','Kettle','Clock','Vase','Towel'])[1 + (g / 8) % 8]
     WHEN 4 THEN (ARRAY['Football','Racket','Yoga Mat','Bottle','Helmet','Gloves','Shoes','Bag'])[1 + (g / 8) % 8]
     WHEN 5 THEN (ARRAY['Puzzle','Robot','Doll','Blocks','Kite','Car','Train','Ball'])[1 + (g / 8) % 8]
     WHEN 6 THEN (ARRAY['T-Shirt','Jacket','Jeans','Scarf','Cap','Socks','Hoodie','Shirt'])[1 + (g / 8) % 8]
     WHEN 7 THEN (ARRAY['Cream','Shampoo','Soap','Lotion','Perfume','Serum','Balm','Mask'])[1 + (g / 8) % 8]
     ELSE        (ARRAY['Tea','Coffee','Honey','Rice','Oats','Nuts','Spices','Chocolate'])[1 + (g / 8) % 8]
   END) || ' ' || g,
  CASE WHEN g > 195 THEN NULL ELSE c END,
  round((5 + random() * 495 * (CASE WHEN c = 1 THEN 4 ELSE 1 END))::numeric, 2),
  floor(random() * 300)::int,
  'A ' || lower((ARRAY['classic','smart','eco','pro','mini','ultra','daily','prime','fresh','royal'])[1 + g % 10])
    || ' product. '
    || (ARRAY['Wireless and light.','Waterproof and strong.','Made from organic material.','Great for kids.',
              'Wireless, waterproof and fast charging.','Handmade with care.','Best seller for travel.',
              'Organic and fresh.','Durable steel body.','Soft cotton, easy to wash.'])[1 + (g * 7) % 10],
  jsonb_build_object(
    'color', (ARRAY['black','white','red','blue','green'])[1 + g % 5],
    'brand', (ARRAY['Acme','Zenith','Nova','Orbit'])[1 + g % 4],
    'tags',  to_jsonb(CASE WHEN g % 3 = 0 THEN ARRAY['sale','new'] WHEN g % 3 = 1 THEN ARRAY['new'] ELSE ARRAY[]::text[] END)
  )
FROM (SELECT g, 1 + (g - 1) % 8 AS c FROM generate_series(1, 200) g) s;

-- ---------- customers: 2000 (ids 1901-2000 never order) ----------

INSERT INTO customers (name, email, city, phone, signup_date)
SELECT
  f || ' ' || l,
  lower(f) || '.' || lower(l) || g || '@example.com',
  CASE WHEN g % 20 = 1 THEN NULL
       ELSE (ARRAY['Mumbai','Delhi','Bengaluru','Pune','Hyderabad','Chennai','Kolkata','Ahmedabad'])[1 + (g * 3) % 8] END,
  CASE WHEN g % 5 IN (1, 3) THEN NULL ELSE '+91 9' || lpad(((g * 7919) % 1000000000)::text, 9, '0') END,
  DATE '2024-01-01' + (g * 7 % 1000)
FROM (
  SELECT g,
    (ARRAY['Aarav','Diya','Ishaan','Ananya','Kabir','Myra','Vihaan','Saanvi','Reyansh','Aadhya',
           'Liam','Emma','Noah','Olivia','Lucas','Mia','Omar','Lena','Yuki','Carlos'])[1 + g % 20] AS f,
    (ARRAY['Sharma','Patel','Reddy','Iyer','Khan','Singh','Das','Menon','Smith','Garcia',
           'Kim','Rossi','Novak','Silva','Haddad'])[1 + (g / 20) % 15] AS l
  FROM generate_series(1, 2000) g
) s;

-- ---------- orders: 100,000 over 2025-01-01 .. 2026-11-25 ----------
-- Items are made first (so each order total = sum of its items).
-- Order ids follow time: a newer order has a bigger id.

CREATE TEMP TABLE tmp_items AS
SELECT o.g AS order_id, p.id AS product_id, 1 + floor(random() * 4)::int AS quantity, p.price AS unit_price
FROM (
  SELECT g, 1 + floor(random() * 190)::int AS first_p, 1 + floor(random() * 3)::int AS n
  FROM generate_series(1, 100000) g
) o
CROSS JOIN LATERAL generate_series(0, o.n - 1) k
JOIN products p ON p.id = 1 + ((o.first_p - 1 + k * 37) % 190);   -- products 191-200 are never sold

INSERT INTO orders (id, customer_id, status, created_at, total, metadata)
SELECT
  s.g,
  1 + floor(power(random(), 1.6) * 1900)::int,          -- customers 1901-2000 never order
  CASE WHEN r < 0.50 THEN 'paid' WHEN r < 0.80 THEN 'shipped' WHEN r < 0.95 THEN 'pending' ELSE 'cancelled' END,
  date_trunc('second', TIMESTAMP '2025-01-01' + ((s.g - 1 + random() * 0.9) * 600) * INTERVAL '1 second'),
  t.total,
  CASE WHEN random() < 0.10 THEN jsonb_build_object('channel', ch, 'coupon', 'NEWYEAR')
       WHEN random() < 0.05 THEN jsonb_build_object('channel', ch, 'gift', true)
       ELSE jsonb_build_object('channel', ch) END
FROM (
  SELECT g, random() AS r,
         (ARRAY['web','web','app','app','app','store'])[1 + floor(random() * 6)::int] AS ch
  FROM generate_series(1, 100000) g
) s
JOIN (SELECT order_id, sum(quantity * unit_price) AS total FROM tmp_items GROUP BY order_id) t
  ON t.order_id = s.g
ORDER BY s.g;

SELECT setval('orders_id_seq', 100000);

INSERT INTO order_items SELECT * FROM tmp_items ORDER BY order_id, product_id;
DROP TABLE tmp_items;

-- Foreign keys added after the bulk load (faster than checking row by row).
ALTER TABLE orders      ADD CONSTRAINT orders_customer_id_fkey     FOREIGN KEY (customer_id) REFERENCES customers(id);
ALTER TABLE order_items ADD CONSTRAINT order_items_order_id_fkey   FOREIGN KEY (order_id)    REFERENCES orders(id) ON DELETE CASCADE;
ALTER TABLE order_items ADD CONSTRAINT order_items_product_id_fkey FOREIGN KEY (product_id)  REFERENCES products(id);
