const file = 'app.ts';
const MUTANTS = [
  ['lets everybody in', "if (!userId) throw new UnauthorizedException('Sign in first');", ''],
  ['shows every user all applications', 'return this.items.filter((item) => item.ownerId === ownerId);', 'return this.items;'],
  ['shows nobody anything', 'return this.items.filter((item) => item.ownerId === ownerId);', 'return [];'],
  ['lets Ravi move Asha’s application', 'item.id === id && item.ownerId === ownerId', 'item.id === id'],
  ['takes a role of one character', "  @MinLength(2)\n  role!: string;", '  role!: string;'],
  ['allows every move', 'if (!MOVES[found.status].includes(status))', 'if (false)'],
  ['allows no move at all', 'if (!MOVES[found.status].includes(status))', 'if (true)'],
  ['answers another error code', "code = 'INVALID_MOVE';", "code = 'CONFLICT';"],
];

export default async function check(ctx, t) {
  const run = async ({ AppModule, apiTest }) => {
    const { http } = await ctx.app(AppModule, { quiet: true });
    return ctx.attempt(() => apiTest(http));
  };
  const right = await run(ctx.load('apiTest', 'AppModule'));
  if (right.error) return t.fail('Your test passes on the correct API', ctx.describe(right.error));
  t.pass('Your test passes on the correct API');
  for (const [what, find, replace] of MUTANTS) {
    const { error } = await run(ctx.loadMutant({ file, find, replace }, 'apiTest', 'AppModule'));
    t.ok(error, `It notices an API that ${what}`, `The check planted a mistake: the API ${what}. Your test still passed.`);
  }
}
