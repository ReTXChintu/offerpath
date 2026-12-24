return db.query.users.findMany({
  columns: { name: true },
  where: eq(users.city, 'Pune'),
  orderBy: [asc(users.id)],
  with: {
    posts: {
      columns: { title: true },
      where: eq(posts.published, true),
      orderBy: [asc(posts.id)],
    },
  },
});
