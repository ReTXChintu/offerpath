const posts = await Post.find({ published: true })
  .select('title views author')
  .sort({ views: -1 })
  .limit(3);

// TODO: this loop is N+1 — one extra query per post. Replace it with .populate('author', 'name')
const out = [];
for (const p of posts) {
  const author = await User.findById(p.author).select('name');
  out.push({ title: p.title, views: p.views, author: { name: author.name } });
}
return out;
