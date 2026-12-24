const users = await User.findAll({
  where: { city: { [Op.in]: ['Pune', 'Delhi'] } },
  attributes: ['id', 'name'],
  include: [{
    model: Post, as: 'posts',
    attributes: ['title'],
    where: { published: true },
    include: [{ model: Tag, as: 'tags', attributes: ['name'], through: { attributes: [] } }],
  }],
  order: [['name', 'ASC']],
});
return users;
