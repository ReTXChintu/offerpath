const post = await prisma.post.update({
  where: { id: 2 },
  data: { views: { increment: 1 } },
});
const views = post.views;

for (let i = 0; i < 2; i++) {
  await prisma.tag.upsert({
    where: { name: 'graphql' },
    update: {},
    create: { name: 'graphql' },
  });
}
const tagCount = await prisma.tag.count();

const { count: deletedDrafts } = await prisma.post.deleteMany({ where: { published: false } });

const comment = await prisma.comment.delete({ where: { id: 7 } });
const deletedComment = comment.text;

return { views, tagCount, deletedDrafts, deletedComment };
