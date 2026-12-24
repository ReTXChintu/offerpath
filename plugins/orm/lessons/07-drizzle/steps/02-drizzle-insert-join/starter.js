// TODO 1: insert the post for Zoya (authorId 5) and use .returning()
const newPost = null;

// TODO 2: change innerJoin to leftJoin, filter city = 'Delhi', order by users.id then posts.id
const rows = await db
  .select({ name: users.name, title: posts.title })
  .from(users)
  .innerJoin(posts, eq(posts.authorId, users.id));

return { newPost, rows };
