const postRepo = dataSource.getRepository(Post);
const userRepo = dataSource.getRepository(User);

// TODO 1: add where (published + MoreThan(100)), order, take and select
const top = await postRepo.find();

// TODO 2: findOne by email, with relations profile and posts
const ravi = null;

return { top, ravi };
