export default async function check(ctx, t) {
  const d = ctx.dockerfile();
  if (!d) return;
  const { df } = ctx;
  const stage = df.finalStage(d);
  const apt = df.runs(stage, /apt-get|\/var\/lib\/apt\/lists/);
  if (!apt.length) return t.fail('The packages are installed', 'Keep the apt-get update and install.');
  t.equal(apt.length, 1, 'All the apt-get work is in one RUN',
    `${apt.length} RUN lines touch apt (lines ${apt.map((r) => r.line).join(', ')}). A file removed in a later layer still takes space in the earlier one.`);
  const text = df.commandText(apt[0]).replace(/\s+/g, ' ');
  t.ok(/apt-get update/.test(text) && /apt-get install/.test(text), 'update and install run together',
    'apt-get update and apt-get install belong in the same RUN, or a cached old package list is used with a newer install.');
  t.ok(/install\b.*(\s-y\b|--yes\b|--assume-yes\b)/.test(text), 'install answers yes by itself', 'Add -y: a build cannot answer the question "Do you want to continue?".');
  t.ok(/--no-install-recommends\b/.test(text), 'Only the needed packages are installed', 'Add --no-install-recommends to skip the recommended extras.');
  const words = text.split(' ');
  const missing = ['python3', 'make', 'g++'].filter((p) => !words.includes(p));
  t.ok(!missing.length, 'python3, make and g++ are installed', `Missing: ${missing.join(', ')}.`);
  t.ok(/rm -rf \/var\/lib\/apt\/lists\/?\*?/.test(text), 'The apt lists are removed in the same RUN',
    'Add the removal of /var/lib/apt/lists/* at the end of the same RUN.');
  t.ok(/apt-get update\s*&&/.test(text) && !/;/.test(text), 'The commands are chained with &&',
    'Join the commands with &&, so the build stops when one fails (with ; it carries on).');
}
