// A tiny fake database. Every call counts as one "trip" (like one SQL query),
// so lessons can show how many times the database was hit.

const SEED = {
  users: [
    { id: '1', name: 'Alice Smith', email: 'alice@example.com', role: 'ADMIN', created_at: '2024-01-10' },
    { id: '2', name: 'Bob Kumar', email: 'bob@example.com', role: 'USER', created_at: '2024-02-14' },
    { id: '3', name: 'Chen Li', email: 'chen@example.com', role: 'USER', created_at: '2024-03-03' },
  ],
  posts: [
    { id: '1', title: 'GraphQL in 5 minutes', body: 'One endpoint, typed schema, client picks fields.', status: 'PUBLISHED', likes: 10, authorId: '2', created_at: '2024-04-01' },
    { id: '2', title: 'REST vs GraphQL', body: 'Both are fine. Pick by use case.', status: 'PUBLISHED', likes: 25, authorId: '1', created_at: '2024-04-05' },
    { id: '3', title: 'DataLoader explained', body: 'Batch and cache inside one request.', status: 'PUBLISHED', likes: 7, authorId: '3', created_at: '2024-04-09' },
    { id: '4', title: 'My draft about caching', body: 'Not ready yet.', status: 'DRAFT', likes: 0, authorId: '1', created_at: '2024-04-12' },
    { id: '5', title: 'Old news', body: 'This post is archived.', status: 'ARCHIVED', likes: 2, authorId: '2', created_at: '2024-01-20' },
  ],
  comments: [
    { id: '1', text: 'Great intro!', postId: '1', authorId: '1' },
    { id: '2', text: 'Very clear, thanks.', postId: '1', authorId: '3' },
    { id: '3', text: 'I still like REST.', postId: '2', authorId: '2' },
    { id: '4', text: 'Batching is magic.', postId: '3', authorId: '1' },
  ],
  companies: [
    { id: '1', name: 'Acme Corp', city: 'Pune' },
    { id: '2', name: 'Globex', city: 'Bengaluru' },
    { id: '3', name: 'Initech', city: 'Remote' },
  ],
  jobs: [
    { id: '1', title: 'Backend Engineer (Node.js)', type: 'FULL_TIME', salary: 1800000, companyId: '2' },
    { id: '2', title: 'Frontend Engineer (React)', type: 'FULL_TIME', salary: 1600000, companyId: '1' },
    { id: '3', title: 'GraphQL Consultant', type: 'CONTRACT', salary: 900000, companyId: '3' },
    { id: '4', title: 'Full-stack Intern', type: 'INTERNSHIP', salary: 300000, companyId: '1' },
  ],
  applications: [
    { id: '1', jobId: '1', candidateName: 'Sam', email: 'sam@example.com', status: 'APPLIED' },
  ],
  sessions: [
    { token: 'token-alice', userId: '1' },
    { token: 'token-bob', userId: '2' },
    { token: 'token-chen', userId: '3' },
  ],
};

function sqlValue(v) {
  return typeof v === 'number' ? String(v) : `'${v}'`;
}

function makeTable(name, rows, trip) {
  let nextId = rows.length + 1;
  return {
    /** SELECT * FROM table */
    all() {
      trip(`SELECT * FROM ${name}`);
      return rows.slice();
    },
    /** SELECT * FROM table WHERE id = ? (returns the row or null) */
    findById(id) {
      trip(`SELECT * FROM ${name} WHERE id = ${sqlValue(String(id))}`);
      return rows.find((r) => r.id === String(id)) ?? null;
    },
    /**
     * SELECT * FROM table WHERE id IN (...)
     * Like real SQL: rows come back in TABLE order, not in the order of `ids`,
     * and missing ids are simply not in the result.
     */
    findByIds(ids) {
      const wanted = ids.map(String);
      trip(`SELECT * FROM ${name} WHERE id IN (${wanted.map(sqlValue).join(', ')})`);
      return rows.filter((r) => wanted.includes(r.id));
    },
    /** SELECT * FROM table WHERE field = value */
    where(field, value) {
      trip(`SELECT * FROM ${name} WHERE ${field} = ${sqlValue(value)}`);
      return rows.filter((r) => r[field] === value);
    },
    /** SELECT * FROM table WHERE field IN (...) */
    whereIn(field, values) {
      trip(`SELECT * FROM ${name} WHERE ${field} IN (${values.map(sqlValue).join(', ')})`);
      return rows.filter((r) => values.includes(r[field]));
    },
    /** INSERT INTO table ... (returns the new row with its id) */
    insert(data) {
      const row = { id: String(nextId++), ...data };
      trip(`INSERT INTO ${name} (${Object.keys(row).join(', ')}) VALUES (...)`);
      rows.push(row);
      return row;
    },
    /** UPDATE table SET ... WHERE id = ? (returns the updated row or null) */
    update(id, patch) {
      trip(`UPDATE ${name} SET ${Object.keys(patch).join(', ')} WHERE id = ${sqlValue(String(id))}`);
      const row = rows.find((r) => r.id === String(id));
      if (!row) return null;
      Object.assign(row, patch);
      return row;
    },
    /** DELETE FROM table WHERE id = ? (returns true if a row was deleted) */
    delete(id) {
      trip(`DELETE FROM ${name} WHERE id = ${sqlValue(String(id))}`);
      const i = rows.findIndex((r) => r.id === String(id));
      if (i === -1) return false;
      rows.splice(i, 1);
      return true;
    },
  };
}

/** Creates a fresh database (new copy of the seed data) for one run. */
export function createDb() {
  const data = structuredClone(SEED);
  const trips = [];
  const trip = (sql) => trips.push(sql);
  const db = { trips };
  for (const name of Object.keys(data)) db[name] = makeTable(name, data[name], trip);
  // A "remote reviews service" that is down for post 2 (used in the partial-failure lessons).
  db.reviews = {
    averageFor(postId) {
      trip(`GET http://reviews-service/average?post=${postId}`);
      if (String(postId) === '2') throw new Error('Reviews service timeout after 3000ms');
      return { '1': 4.5, '3': 4.8, '4': 3.9, '5': 3.1 }[String(postId)] ?? null;
    },
  };
  db.resetTrips = () => { trips.length = 0; };
  // Direct access to the rows without counting a trip (used by the playground itself).
  Object.defineProperty(db, "raw", { value: data, enumerable: false });
  return db;
}
