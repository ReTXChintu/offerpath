const [newPost] = await db
  .insert(posts)
  .values({ title: 'My first post', published: true, authorId: 5 })
  .returning({ id: posts.id, title: posts.title });

const rows = await db
  .select({ name: users.name, title: posts.title })
  .from(users)
  .leftJoin(posts, eq(posts.authorId, users.id))
  .where(eq(users.city, 'Delhi'))
  .orderBy(asc(users.id), asc(posts.id));

return { newPost, rows };
