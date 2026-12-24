// This loads every post. TODO: use a QueryBuilder with leftJoin + "c.id IS NULL"
const posts = await dataSource.getRepository(Post).find({ order: { id: 'ASC' } });
return posts.map((p) => p.title);
