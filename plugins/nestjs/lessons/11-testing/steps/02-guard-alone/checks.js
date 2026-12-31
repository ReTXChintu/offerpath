const file = 'roles.guard.ts';
const MUTANTS = [
  ['lets every role in', 'return roles.includes(user.role);', 'return true;'],
  ['refuses a route without roles', 'if (!roles) return true;', 'if (!roles) return false;'],
  [
    'asks the controller first',
    '      context.getHandler(),\n      context.getClass(),\n',
    '      context.getClass(),\n      context.getHandler(),\n',
  ],
  ['never looks at the controller', '      context.getHandler(),\n      context.getClass(),\n', '      context.getHandler(),\n'],
  ['joins the roles of both', 'this.reflector.getAllAndOverride(', 'this.reflector.getAllAndMerge('],
];

export default async function check(ctx, t) {
  const { rolesGuardTest } = ctx.load('rolesGuardTest');
  const right = await ctx.attempt(() => rolesGuardTest());
  if (right.error) return t.fail('Your test passes on the correct guard', ctx.describe(right.error));
  t.pass('Your test passes on the correct guard');
  for (const [what, find, replace] of MUTANTS) {
    const mutant = ctx.loadMutant({ file, find, replace }, 'rolesGuardTest');
    const { error } = await ctx.attempt(() => mutant.rolesGuardTest());
    t.ok(error, `It notices a guard that ${what}`, `The check planted a guard that ${what}. Your test still passed.`);
  }
}
