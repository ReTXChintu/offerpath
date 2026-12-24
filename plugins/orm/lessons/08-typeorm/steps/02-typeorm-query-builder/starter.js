return dataSource.getRepository(User)
  .createQueryBuilder('u')
  // TODO: LEFT JOIN the posts (u.posts) as 'p'
  .select('u.name', 'name')
  // TODO: addSelect COUNT(p.id) as postCount and COALESCE(SUM(p.views), 0) as totalViews
  // TODO: groupBy u.id and order by totalViews DESC
  .getRawMany();
