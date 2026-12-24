const posts = await dataSource
  .getRepository(Post)
  .createQueryBuilder('p')
  .leftJoin('p.comments', 'c')
  .where('c.id IS NULL')
  .orderBy('p.id', 'ASC')
  .getMany();
return posts.map((p) => p.title);
