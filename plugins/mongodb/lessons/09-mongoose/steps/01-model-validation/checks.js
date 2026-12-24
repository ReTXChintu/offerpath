export default async function check(ctx, t) {
  const mod = await ctx.load(['defineCourse']);
  const conn = await ctx.connection();
  const Course = await ctx.call('defineCourse runs', () => mod.defineCourse(conn));
  t.ok(Course && Course.db === conn, 'The model is registered on conn', 'The model is not on the given connection. Use conn.model, not the global mongoose.model (that one talks to another connection).');
  if (!Course || Course.db !== conn) return;
  const c = await ctx.call('Course.create runs for a valid course', () => Course.create({ title: '  Intro to MongoDB ', price: 499 }));
  t.equal(c.title, 'Intro to MongoDB', 'The title is trimmed');
  t.equal(c.slug, 'intro-to-mongodb', 'The slug is set before saving', c.slug === undefined ? 'No slug: add a pre save hook that sets it from the title.' : undefined);
  t.equal(c.level, 'beginner', 'level defaults to beginner');
  t.ok(c.createdAt instanceof Date && c.updatedAt instanceof Date, 'createdAt and updatedAt are added', 'Turn on timestamps in the schema options.');
  const errorsOf = async (doc) => {
    const r = await ctx.attempt(() => Course.create(doc));
    return r.error?.name === 'ValidationError' ? Object.keys(r.error.errors).sort() : r.error ? r.message : 'saved';
  };
  t.equal(await errorsOf({ price: 10 }), ['title'], 'A missing title is a validation error');
  t.equal(await errorsOf({ title: 'Go', price: 10 }), ['title'], 'A title shorter than 3 is a validation error');
  t.equal(await errorsOf({ title: 'Docker', price: -1 }), ['price'], 'A negative price is a validation error');
  t.equal(await errorsOf({ title: 'Docker' }), ['price'], 'A missing price is a validation error');
  t.equal(await errorsOf({ title: 'Docker', price: 5, level: 'expert' }), ['level'], 'An unknown level is a validation error');
  c.title = 'Advanced Aggregation';
  await ctx.call('save runs after a change', () => c.save());
  t.equal((await conn.collection('courses').findOne({ _id: c._id }))?.slug, 'advanced-aggregation', 'The slug follows the title on every save');
}
