const MESSAGES = ['Enter the company', 'Enter a link that starts with https://', 'Enter a day up to today'];
const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

export default async function check(ctx, t) {
  const { JobForm } = await ctx.load('JobForm');
  const created = [];
  const view = await ctx.render(JobForm, { on: { created: (job) => created.push({ ...job }) } });
  const errors = () => ['company', 'link', 'sent'].map((f) => view.text(`.${f}-error`)).filter(Boolean);
  const fill = async (company, link, sent) => {
    await view.type('.company', company);
    await view.type('.link', link);
    await view.type('.sent', sent);
  };
  t.equal(errors(), [], 'At first it complains about nothing');
  await view.type('.link', 'orbit');
  t.equal(errors(), [], 'Not while a field is being filled in');
  await view.blur('.link');
  t.equal(errors(), [MESSAGES[1]], 'After a field was left, its message is shown, and only its own');
  await view.submit();
  t.equal(errors(), MESSAGES, 'A submit shows every message');
  t.equal(created, [], 'And an invalid form emits nothing');

  await fill('  Orbit ', 'https://orbit.example/jobs/7', day(0));
  t.equal(errors(), [], 'With good values the messages go');
  await view.type('.sent', day(3));
  t.equal(errors(), [MESSAGES[2]], 'A day in the future is refused');
  await view.type('.sent', day(-3));
  await view.type('.link', 'http://orbit.example');
  t.equal(errors(), [MESSAGES[1]], 'http:// is refused');
  await view.type('.link', 'https://');
  t.equal(errors(), [MESSAGES[1]], 'https:// alone is refused');
  await view.type('.link', 'https://orbit.example/jobs/7');
  await view.type('.company', ' O ');
  t.equal(errors(), [MESSAGES[0]], 'Spaces don’t make a company’s name longer');
  await view.type('.company', '  Orbit ');
  await view.submit();
  const job = { company: 'Orbit', link: 'https://orbit.example/jobs/7', sent: day(-3) };
  t.equal(created, [job], 'A valid form emits created, with the company trimmed');

  await view.set({ saving: true });
  t.ok(view.el('button')?.disabled, 'While saving the button is disabled');
  await view.submit();
  t.equal(created.length, 1, 'And Enter emits nothing either', 'The form was submitted a second time while the first was being saved.');
  await view.set({ saving: false, serverError: 'You added this link before' });
  t.equal(view.text('.server-error'), 'You added this link before', 'The server’s error is shown');
  t.equal(view.value('.company').trim(), 'Orbit', 'What was entered is still there');
  await view.submit();
  t.equal(created.length, 2, 'And it can be sent again');
  await view.set({ serverError: '' });
  t.ok(!view.text('.server-error'), 'Without a server error there is no message');
}
