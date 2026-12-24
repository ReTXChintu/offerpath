// N+1: 1 query for the posts + 1 query per post for the author
const posts = await prisma.post.findMany({ orderBy: { id: 'asc' } });
const result = [];
for (const p of posts) {
  const author = await prisma.user.findUnique({ where: { id: p.authorId } });
  result.push({ title: p.title, author: author.name });
}
return result;
// TODO: get the authors together with the posts (include / select)
