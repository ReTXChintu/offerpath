// This works, but sends 1 + N queries. Rewrite it with db.query.users.findMany({ with: ... })
const pune = await db.select({ id: users.id, name: users.name })
  .from(users).where(eq(users.city, 'Pune')).orderBy(asc(users.id));

const result = [];
for (const u of pune) {
  const userPosts = await db.select({ title: posts.title }).from(posts)
    .where(and(eq(posts.authorId, u.id), eq(posts.published, true)))
    .orderBy(asc(posts.id));
  result.push({ name: u.name, posts: userPosts });
}
return result;
