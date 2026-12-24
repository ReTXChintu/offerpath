const postRepo = dataSource.getRepository(Post);
const userRepo = dataSource.getRepository(User);

const top = await postRepo.find({
  where: { published: true, views: MoreThan(100) },
  order: { views: 'DESC' },
  take: 3,
  select: { id: true, title: true, views: true },
});

const ravi = await userRepo.findOne({
  where: { email: 'ravi@example.com' },
  relations: { profile: true, posts: true },
});

return { top, ravi };
