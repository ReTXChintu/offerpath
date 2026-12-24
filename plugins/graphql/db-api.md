The fake database is available as `context.db` in resolvers (and as `db` at the top level of your code). Every call is **one DB trip** and is listed under **DB calls** in the output.

Tables: `users`, `posts`, `comments`, `companies`, `jobs`, `applications`, `sessions`. All ids are **strings** (`"1"`, `"2"` ...).

| Function | Like SQL | Returns |
|---|---|---|
| `db.users.all()` | `SELECT * FROM users` | array of rows |
| `db.users.findById(id)` | `... WHERE id = ?` | one row or `null` |
| `db.users.findByIds(ids)` | `... WHERE id IN (...)` | rows in **table order** (not the order of `ids`); missing ids are left out |
| `db.posts.where('authorId', '1')` | `... WHERE authorId = '1'` | array of rows |
| `db.posts.whereIn('authorId', ['1','2'])` | `... WHERE authorId IN (...)` | array of rows |
| `db.posts.insert({ title, ... })` | `INSERT` | the new row, with a new `id` |
| `db.posts.update(id, { likes: 5 })` | `UPDATE ... WHERE id = ?` | the updated row or `null` |
| `db.users.delete(id)` | `DELETE ... WHERE id = ?` | `true` / `false` |

Row shapes:

```text
users:        { id, name, email, role ('ADMIN' | 'USER'), created_at }
posts:        { id, title, body, status, likes, authorId, created_at }
comments:     { id, text, postId, authorId }
companies:    { id, name, city }
jobs:         { id, title, type, salary, companyId }
applications: { id, jobId, candidateName, email, status }
sessions:     { token, userId }       tokens: token-alice (ADMIN), token-bob, token-chen
```

Also ready to use in your code (no import needed): `GraphQLError`, `DataLoader`, `toCursor(id)`, `fromCursor(cursor)`, `console.log`.
