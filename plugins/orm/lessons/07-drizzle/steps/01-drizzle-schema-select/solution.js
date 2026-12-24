const rows = await db
  .select({ id: posts.id, title: posts.title, views: posts.views })
  .from(posts)
  .where(and(eq(posts.published, true), gte(posts.views, 100)))
  .orderBy(desc(posts.views));
return rows;
