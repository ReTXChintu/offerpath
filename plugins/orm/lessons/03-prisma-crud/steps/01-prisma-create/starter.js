const neha = await prisma.user.create({
  data: {
    email: 'neha@example.com',
    name: 'Neha',
    city: 'Bengaluru',
    // TODO: profile: { create: ... }
    // TODO: posts: { create: [{ title, published, tags: { connect: [...] } }] }
  },
  // TODO: include profile and posts (with tags)
});
return neha;
