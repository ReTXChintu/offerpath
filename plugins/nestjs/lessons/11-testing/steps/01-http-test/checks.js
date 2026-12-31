const file = 'signup.module.ts';
const MUTANTS = [
  ['sends no mail', "    await this.mailer.send(email, 'Welcome');\n", '\n'],
  ['sends the mail to somebody else', "this.mailer.send(email, 'Welcome')", "this.mailer.send('admin@example.com', 'Welcome')"],
  ['answers without the email', 'return { id: this.emails.length, email };', 'return { id: this.emails.length };'],
  ['takes the same email twice', 'if (this.emails.includes(email)) throw', 'if (false) throw'],
  [
    'sends a second mail before it refuses',
    'if (this.emails.includes(email)) throw',
    "if (this.emails.includes(email)) await this.mailer.send(email, 'Again');\n    if (this.emails.includes(email)) throw",
  ],
  ['answers 200 instead of 201', "@Post()\n", "@(require('@nestjs/common').HttpCode)(200)\n  @Post()\n"],
];

export default async function check(ctx, t) {
  const { signupTest } = ctx.load('signupTest');
  const right = await ctx.attempt(() => signupTest());
  if (right.error) return t.fail('Your test passes on the correct code', ctx.describe(right.error));
  t.pass('Your test passes on the correct code');
  for (const [what, find, replace] of MUTANTS) {
    const mutant = ctx.loadMutant({ file, find, replace }, 'signupTest');
    const { error } = await ctx.attempt(() => mutant.signupTest());
    t.ok(error, `It notices a signup that ${what}`, `The check planted a mistake: the signup ${what}. Your test still passed.`);
  }
}
