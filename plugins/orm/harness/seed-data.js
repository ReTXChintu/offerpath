// One small data set, used by every ORM so you can compare them.
export const users = [
  { id: 1, email: 'asha@example.com', name: 'Asha', role: 'ADMIN', city: 'Pune', balance: 500, createdAt: '2026-01-01T10:00:00.000Z' },
  { id: 2, email: 'ravi@example.com', name: 'Ravi', role: 'USER', city: 'Delhi', balance: 300, createdAt: '2026-01-02T10:00:00.000Z' },
  { id: 3, email: 'meera@example.com', name: 'Meera', role: 'USER', city: 'Mumbai', balance: 200, createdAt: '2026-01-03T10:00:00.000Z' },
  { id: 4, email: 'kiran@example.com', name: 'Kiran', role: 'USER', city: 'Pune', balance: 100, createdAt: '2026-01-04T10:00:00.000Z' },
  { id: 5, email: 'zoya@example.com', name: 'Zoya', role: 'USER', city: 'Delhi', balance: 0, createdAt: '2026-01-05T10:00:00.000Z' },
];

export const profiles = [
  { id: 1, bio: 'Backend developer. Loves SQL.', userId: 1 },
  { id: 2, bio: 'Full-stack, NestJS and Mongo.', userId: 2 },
  { id: 3, bio: 'Frontend, React and design.', userId: 3 },
];

export const posts = [
  { id: 1, title: 'Intro to Prisma', content: 'Prisma is a type-safe ORM.', published: true, views: 120, authorId: 1, createdAt: '2026-02-01T09:00:00.000Z' },
  { id: 2, title: 'SQL joins explained', content: 'INNER, LEFT and RIGHT joins.', published: true, views: 300, authorId: 1, createdAt: '2026-02-02T09:00:00.000Z' },
  { id: 3, title: 'Draft: Indexes', content: 'Work in progress.', published: false, views: 0, authorId: 1, createdAt: '2026-02-03T09:00:00.000Z' },
  { id: 4, title: 'Mongo vs Postgres', content: 'Documents or tables?', published: true, views: 80, authorId: 2, createdAt: '2026-02-04T09:00:00.000Z' },
  { id: 5, title: 'NestJS tips', content: 'Modules, providers, guards.', published: true, views: 200, authorId: 2, createdAt: '2026-02-05T09:00:00.000Z' },
  { id: 6, title: 'React hooks', content: 'useState and useEffect.', published: true, views: 150, authorId: 3, createdAt: '2026-02-06T09:00:00.000Z' },
  { id: 7, title: 'Draft: Testing', content: 'Jest or Vitest?', published: false, views: 5, authorId: 3, createdAt: '2026-02-07T09:00:00.000Z' },
  { id: 8, title: 'Node streams', content: 'Readable, writable, pipe.', published: true, views: 60, authorId: 4, createdAt: '2026-02-08T09:00:00.000Z' },
];

export const tags = [
  { id: 1, name: 'prisma' },
  { id: 2, name: 'sql' },
  { id: 3, name: 'mongodb' },
  { id: 4, name: 'nestjs' },
  { id: 5, name: 'react' },
  { id: 6, name: 'node' },
];

// [postId, tagId]
export const postTags = [
  [1, 1], [1, 2], [1, 6],
  [2, 2],
  [3, 2],
  [4, 3], [4, 2],
  [5, 4], [5, 6],
  [6, 5],
  [8, 6],
];

export const comments = [
  { id: 1, text: 'Great intro!', postId: 1, authorId: 2, createdAt: '2026-03-01T08:00:00.000Z' },
  { id: 2, text: 'Very clear, thanks.', postId: 1, authorId: 3, createdAt: '2026-03-02T08:00:00.000Z' },
  { id: 3, text: 'Thanks!', postId: 2, authorId: 4, createdAt: '2026-03-03T08:00:00.000Z' },
  { id: 4, text: 'Nice comparison.', postId: 4, authorId: 1, createdAt: '2026-03-04T08:00:00.000Z' },
  { id: 5, text: 'Useful tips.', postId: 5, authorId: 3, createdAt: '2026-03-05T08:00:00.000Z' },
  { id: 6, text: 'Love hooks.', postId: 6, authorId: 2, createdAt: '2026-03-06T08:00:00.000Z' },
  { id: 7, text: 'More please!', postId: 6, authorId: 4, createdAt: '2026-03-07T08:00:00.000Z' },
];
