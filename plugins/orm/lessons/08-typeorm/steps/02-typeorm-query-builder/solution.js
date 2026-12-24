return dataSource.getRepository(User)
  .createQueryBuilder('u')
  .leftJoin('u.posts', 'p')
  .select('u.name', 'name')
  .addSelect('COUNT(p.id)', 'postCount')
  .addSelect('COALESCE(SUM(p.views), 0)', 'totalViews')
  .groupBy('u.id')
  .orderBy('totalViews', 'DESC')
  .getRawMany();
