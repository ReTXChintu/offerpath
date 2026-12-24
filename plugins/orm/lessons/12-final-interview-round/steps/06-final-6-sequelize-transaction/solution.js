async function createPost(title, tagNames) {
  await sequelize.transaction(async (t) => {
    const post = await Post.create({ title, published: true, authorId: 1 }, { transaction: t });
    const tags = await Tag.findAll({ where: { name: tagNames }, transaction: t });
    if (tags.length !== tagNames.length) throw new Error('Unknown tag');
    await post.addTags(tags, { transaction: t });
  });
}

const out = [];
for (const [title, names] of [['Prisma vs Sequelize', ['prisma', 'sql']], ['Bad post', ['prisma', 'nope']]]) {
  try { await createPost(title, names); out.push('ok'); } catch (e) { out.push('failed: ' + e.message); }
}
return out;
