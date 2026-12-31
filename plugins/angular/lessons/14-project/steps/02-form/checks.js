const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const ERRORS = { company: 'Enter the company', link: 'Enter a link that starts with https://', sent: 'Enter a day up to today' };

export default async function check(ctx, t) {
  const { ApplicationForm } = await ctx.load('ApplicationForm');
  const { signal } = ctx.ng.core;
  const got = [];
  const saving = signal(false);
  const serverError = signal('');
  const view = await ctx.host(
    '<app-application-form [saving]="saving()" [serverError]="serverError()" (created)="got($event)" />',
    { imports: [ApplicationForm], props: { saving, serverError, got: (v) => got.push(v) } },
  );
  const shown = () => Object.fromEntries(Object.keys(ERRORS).filter((k) => view.el(`.${k}-error`)).map((k) => [k, view.text(`.${k}-error`)]));
  t.equal(shown(), {}, 'A fresh form shows no message');
  await view.type('.company', 'O');
  t.equal(shown(), {}, 'Nor while the first letter is typed');
  await view.blur('.company');
  t.equal(shown(), { company: ERRORS.company }, 'Leaving a field shows its message, and only that');
  await view.submit();
  t.equal([shown(), got.length], [ERRORS, 0], 'Submitting shows every message and emits nothing');

  await view.type('.company', '   O   ');
  t.ok(shown().company, 'Spaces around the company don’t count', '"   O   " was accepted as a company.');
  await view.type('.link', 'http://orbit.example/jobs');
  t.ok(shown().link, 'A link with http:// is refused', 'http:// was accepted.');
  await view.type('.sent', day(2));
  t.ok(shown().sent, 'A day in the future is refused', `${day(2)} was accepted.`);

  await view.type('.company', ' Orbit ');
  await view.type('.link', 'https://orbit.example/jobs/7');
  await view.type('.sent', day(-2));
  t.equal(shown(), {}, 'With good values the messages go away');
  saving.set(true);
  await ctx.settle();
  t.ok(view.el('button').disabled, 'While saving the button is disabled');
  await view.submit();
  t.equal(got, [], 'While saving, the Enter key emits nothing', 'A submit while saving emitted the application a second time.');
  saving.set(false);
  serverError.set('You have this application already');
  await ctx.settle();
  t.equal(view.text('.server-error'), 'You have this application already', 'The server’s message is shown');
  serverError.set('');
  await ctx.settle();
  t.ok(!view.el('.server-error'), 'Without one there is no empty message');
  await view.submit();
  t.equal(got, [{ company: 'Orbit', link: 'https://orbit.example/jobs/7', sent: day(-2) }], 'A valid form emits the application, the company trimmed');
}
