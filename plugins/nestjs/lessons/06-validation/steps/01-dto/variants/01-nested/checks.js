export default async function check(ctx, t) {
  const { AppModule, configure } = ctx.load('AppModule', 'configure');
  const { http } = await ctx.app(AppModule, { setup: configure });
  const post = (questions) => http.post('/quizzes').send({ title: 'NestJS', questions });
  const good = await post([{ text: 'What is a guard?' }, { text: 'What is a pipe?' }]);
  t.status(good, 201, 'A quiz with two good questions is saved', 'With forbidNonWhitelisted, a nested object of an unknown class is refused.');
  t.equal(good.body?.count, 2, 'Both questions arrived');
  t.status(await post([{ text: 5 }]), 400, 'A question whose text is a number is refused');
  t.status(await post([{ text: 'What is a guard?' }, { text: 'Hm' }]), 400, 'One short question among good ones is refused');
  t.status(await post([{ text: 'What is a guard?', isAdmin: true }]), 400, 'An unknown property inside a question is refused');
  t.status(await post([]), 400, 'An empty list is refused');
  t.status(await post('none'), 400, 'Something that is not a list is refused');
}
