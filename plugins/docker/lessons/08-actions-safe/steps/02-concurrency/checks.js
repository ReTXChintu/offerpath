export const main = '.github/workflows/ci.yml';

const norm = (c) => (typeof c === 'string' ? { group: c } : (c ?? {}));

export default async function check(ctx, t) {
  const w = await ctx.workflow();
  if (!w) return;
  const { rules } = ctx;
  const top = w.data.concurrency;
  if (!top) t.fail('The workflow has a concurrency group', 'Add a concurrency key at the top level.');
  else {
    const c = norm(top);
    const exprs = rules.expressions(c.group).join(' ');
    t.ok(/github\.workflow/.test(exprs) && /github\.(ref|head_ref)\b/.test(exprs), 'The group is per workflow and branch',
      `The group is "${c.group}"${ctx.at(w.line(['concurrency']))}. Make it from github.workflow and github.ref, so branches don't cancel each other.`);
    const cancel = c['cancel-in-progress'];
    t.ok(cancel === true || /event_name\s*==\s*'pull_request'/.test(String(cancel ?? '')), 'Outdated runs are cancelled',
      'Set cancel-in-progress to true (or true only for pull requests), so a new push cancels the old run.');
  }
  const deploy = rules.jobsOf(w.data).deploy;
  if (!deploy) return t.fail('There is a deploy job', 'Keep the deploy job.');
  const d = norm(deploy.concurrency);
  t.equal(d.group ?? null, 'production', 'deploy has the group production',
    deploy.concurrency ? `The deploy group is "${d.group}".` : 'Add a concurrency group called production to the deploy job.');
  t.ok(!d['cancel-in-progress'], 'A running deploy is never cancelled',
    'cancel-in-progress on a deploy can stop it halfway, with half the servers updated. Set it to false.');
}
