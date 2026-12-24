// The sample shop every MongoDB run starts with, in its own database:
//   users     300   { _id, name, email, city, age, plan, skills[], address{city,pin}, createdAt, lastLoginAt? }
//   products  120   { _id, sku, name, category, price, stock, tags[], createdAt }
//   orders   2000   { _id, userId, status, items[{productId, sku, qty, price}], total, city, createdAt }
//   reviews   600   { _id, productId, userId, stars, text, createdAt }
// The data is made by a seeded random generator, so it is the same in every run.
// No indexes besides _id: lessons add them.
import { ObjectId } from 'mongodb';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable ObjectId: a fixed time part, the collection's letter, then the number. */
export const oid = (kind, n) =>
  ObjectId.createFromHexString(
    '65a0c000' + kind.charCodeAt(0).toString(16).padStart(2, '0') + n.toString(16).padStart(14, '0'),
  );

const FIRST = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Sara', 'Vikram', 'Anaya', 'Ishaan', 'Priya', 'Arjun', 'Neha', 'Dev', 'Tara', 'Kiran', 'Zoya', 'Liam', 'Emma', 'Noah', 'Mia'];
const LAST = ['Shah', 'Patel', 'Iyer', 'Khan', 'Singh', 'Das', 'Rao', 'Mehta', 'Nair', 'Gupta', 'Brown', 'Smith'];
const CITIES = ['Ahmedabad', 'Bengaluru', 'Mumbai', 'Pune', 'Delhi', 'Hyderabad', 'London', 'Berlin'];
const PLANS = ['free', 'free', 'free', 'pro', 'pro', 'team'];
const SKILLS = ['react', 'node', 'mongodb', 'sql', 'aws', 'docker', 'typescript', 'graphql'];
const CATEGORIES = ['books', 'electronics', 'home', 'toys', 'sports'];
const NOUNS = {
  books: ['Notebook', 'Novel', 'Cookbook', 'Atlas', 'Guide'],
  electronics: ['Headphones', 'Keyboard', 'Mouse', 'Charger', 'Speaker'],
  home: ['Lamp', 'Mug', 'Pillow', 'Clock', 'Plant pot'],
  toys: ['Puzzle', 'Robot', 'Kite', 'Blocks', 'Yo-yo'],
  sports: ['Ball', 'Racket', 'Bottle', 'Mat', 'Gloves'],
};
const ADJ = ['Blue', 'Classic', 'Mini', 'Pro', 'Eco', 'Smart', 'Big', 'Travel'];
const TAGS = ['sale', 'new', 'gift', 'eco', 'bestseller'];
const STATUSES = ['paid', 'paid', 'paid', 'shipped', 'shipped', 'pending', 'cancelled'];
const DAY = 86_400_000;
const START = Date.UTC(2026, 0, 1);

export function makeSeed() {
  const r = rng(20261224);
  const pick = (xs) => xs[Math.floor(r() * xs.length)];
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

  const users = [];
  for (let i = 1; i <= 300; i++) {
    const first = FIRST[i % FIRST.length];
    const last = LAST[(i * 7) % LAST.length];
    const city = CITIES[(i * 3 + int(0, 1)) % CITIES.length];
    const u = {
      _id: oid('u', i),
      name: `${first} ${last}`,
      email: `${first}.${last}${i}@example.com`.toLowerCase(),
      city,
      age: int(19, 62),
      plan: pick(PLANS),
      skills: [...new Set([pick(SKILLS), pick(SKILLS), pick(SKILLS)])].slice(0, int(1, 3)),
      address: { city, pin: String(int(110001, 799999)) },
      createdAt: new Date(START + int(0, 300) * DAY),
    };
    if (r() < 0.8) u.lastLoginAt = new Date(START + int(200, 355) * DAY);
    users.push(u);
  }

  const products = [];
  for (let i = 1; i <= 120; i++) {
    const category = CATEGORIES[i % CATEGORIES.length];
    const tags = TAGS.filter(() => r() < 0.25);
    products.push({
      _id: oid('p', i),
      sku: `P${String(i).padStart(3, '0')}`,
      name: `${ADJ[i % ADJ.length]} ${NOUNS[category][Math.floor(i / 5) % 5]} ${i}`,
      category,
      price: int(2, 400) * 5,
      stock: r() < 0.1 ? 0 : int(1, 250),
      tags,
      createdAt: new Date(START + int(0, 330) * DAY),
    });
  }

  const orders = [];
  for (let i = 1; i <= 2000; i++) {
    const user = users[int(0, users.length - 1)];
    const n = int(1, 4);
    const items = [];
    for (let k = 0; k < n; k++) {
      const p = products[int(0, products.length - 1)];
      if (items.some((it) => it.sku === p.sku)) continue;
      items.push({ productId: p._id, sku: p.sku, qty: int(1, 3), price: p.price });
    }
    orders.push({
      _id: oid('o', i),
      userId: user._id,
      status: pick(STATUSES),
      items,
      total: items.reduce((s, it) => s + it.qty * it.price, 0),
      city: user.city,
      createdAt: new Date(START + int(0, 357) * DAY + int(0, DAY - 1)),
    });
  }

  const reviews = [];
  for (let i = 1; i <= 600; i++) {
    const p = products[int(0, products.length - 1)];
    const stars = Math.min(5, Math.max(1, Math.round(2.5 + r() * 3 + (p.price > 1000 ? 0.5 : 0))));
    reviews.push({
      _id: oid('r', i),
      productId: p._id,
      userId: users[int(0, users.length - 1)]._id,
      stars,
      text: stars >= 4 ? 'Works well, would buy again.' : stars === 3 ? 'It is okay.' : 'Not what I expected.',
      createdAt: new Date(START + int(0, 357) * DAY),
    });
  }
  return { users, products, orders, reviews };
}

let cached = null;

/** Inserts the sample data into an empty database. */
export async function seed(db) {
  cached ??= makeSeed();
  for (const [name, docs] of Object.entries(cached)) {
    // Every doc has its _id, so insertMany leaves the objects as they are.
    await db.collection(name).insertMany(docs, { ordered: true });
  }
}
