// TODO: delete Ravi with ONE prisma.user.delete call (the database cascades the rest)

const [profiles, posts, comments] = await prisma.$transaction([
  prisma.profile.count(),
  prisma.post.count(),
  prisma.comment.count(),
]);
return { profiles, posts, comments };
