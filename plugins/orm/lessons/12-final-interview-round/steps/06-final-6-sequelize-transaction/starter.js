async function createPost(title, tagNames) {
  // TODO: wrap everything in sequelize.transaction(async (t) => { ... }) and pass { transaction: t }
  const post = await Post.create({ title, published: true, authorId: 1 });
  const tags = await Tag.findAll({ where: { name: tagNames } });
  if (tags.length !== tagNames.length) throw new Error('Unknown tag');
  await post.addTags(tags);
}

const out = [];
for (const [title, names] of [['Prisma vs Sequelize', ['prisma', 'sql']], ['Bad post', ['prisma', 'nope']]]) {
  try { await createPost(title, names); out.push('ok'); } catch (e) { out.push('failed: ' + e.message); }
}
return out;
