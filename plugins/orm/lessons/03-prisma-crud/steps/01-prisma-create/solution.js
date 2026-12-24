const neha = await prisma.user.create({
  data: {
    email: 'neha@example.com',
    name: 'Neha',
    city: 'Bengaluru',
    profile: { create: { bio: 'Loves Prisma' } },
    posts: {
      create: [{
        title: 'Hello Prisma',
        published: true,
        tags: { connect: [{ name: 'prisma' }, { name: 'node' }] },
      }],
    },
  },
  include: { profile: true, posts: { include: { tags: true } } },
});
return neha;
