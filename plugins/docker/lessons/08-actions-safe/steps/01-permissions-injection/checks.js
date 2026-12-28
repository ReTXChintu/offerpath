export const main = '.github/workflows/pr.yml';

/** A step's env variable whose value has `re` in an expression, and the script uses it. */
function viaEnv(rules, step, re) {
  const env = step?.env ?? {};
  const name = Object.keys(env).find((k) => rules.expressions(env[k]).some((e) => re.test(e)));
  return name && new RegExp(`\\$\\{?${name}\\b`).test(step.run ?? '') ? name : null;
}

export default async function check(ctx, t) {
  const w = await ctx.workflow();
  if (!w) return;
  const { rules } = ctx;
  const perms = w.data.permissions;
  if (perms === undefined || typeof perms === 'string')
    t.fail('The token can only read the code',
      perms ? `permissions: ${perms}${ctx.at(w.line(['permissions']))} gives every step write access. Set contents to read.` : 'Without permissions the token gets the repository\'s default, which may be write. Set contents to read.');
  else {
    const writes = Object.entries(perms).filter(([, v]) => v === 'write').map(([k]) => k);
    t.ok(perms.contents === 'read' && !writes.length, 'The token can only read the code',
      writes.length ? `${writes.join(', ')} is write. This job only reads.` : 'Set contents: read.');
  }

  const scripts = [];
  for (const [jn, job] of Object.entries(rules.jobsOf(w.data)))
    rules.stepsOf(job).forEach((s, i) => s.run && scripts.push({ s, path: ['jobs', jn, 'steps', i, 'run'] }));
  const injected = scripts.filter(({ s }) => rules.expressions(s.run).some((e) => rules.UNTRUSTED.test(e)));
  t.ok(!injected.length, 'No untrusted data is pasted into a script',
    `The script${ctx.at(w.line(injected[0]?.path ?? []))} puts the pull request title into the shell code. A title with a quote and a command runs that command. Pass it through env.`);
  const secret = scripts.filter(({ s }) => rules.expressions(s.run).some((e) => /\bsecrets\./.test(e)));
  t.ok(!secret.length, 'No secret is pasted into a script',
    `The script${ctx.at(w.line(secret[0]?.path ?? []))} has the secret in its text. Pass it through env and use the variable.`);

  const steps = rules.stepsOf(rules.jobsOf(w.data).check);
  const title = steps.find((s) => /feat:|fix:/.test(s.run ?? ''));
  t.ok(title && viaEnv(rules, title, /github\.event\.pull_request\.title/), 'The title arrives in an environment variable',
    'Give the title step an env entry TITLE with the pull request title, and use "$TITLE" in the script.');
  const upload = steps.find((s) => /curl/.test(s.run ?? ''));
  t.ok(upload && viaEnv(rules, upload, /secrets\.COVERAGE_TOKEN/), 'The token arrives in an environment variable',
    'Give the upload step an env entry COVERAGE_TOKEN with the secret, and use "$COVERAGE_TOKEN" in the script.');
}
