const users = await User.findAll({
  // TODO 1: where city is in ['Pune', 'Delhi'] (use Op.in)
  attributes: ['id', 'name'],
  include: [{
    model: Post, as: 'posts',
    attributes: ['title'],
    // TODO 2: only published posts
    // TODO 3: include the tags (as 'tags'), only the name, and hide the join table
  }],
  order: [['name', 'ASC']],
});
return users;
