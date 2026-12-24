await prisma.user.delete({ where: { email: 'ravi@example.com' } });

const [profiles, posts, comments] = await prisma.$transaction([
  prisma.profile.count(),
  prisma.post.count(),
  prisma.comment.count(),
]);
return { profiles, posts, comments };
