const NODE = /^(node|1000)(:(node|1000))?$/;

export default async function check(ctx, t) {
  const d = ctx.dockerfile();
  if (!d) return;
  const { df } = ctx;
  const stage = df.finalStage(d);
  const user = df.last(stage, 'USER');
  const cmd = df.last(stage, 'CMD');
  if (!user) t.fail('The container does not run as root', 'There is no USER, so the app runs as root. The Node image has a user called node.');
  else if (df.isRoot(user.value)) t.fail('The container does not run as root', `USER ${user.value}${ctx.at(user.line)} is root.`);
  else t.ok(NODE.test(user.value), 'It runs as node', `USER is "${user.value}". Use the node user the image already has.`);
  if (user && cmd) t.ok(df.pos(stage, user) < df.pos(stage, cmd), 'USER comes before CMD', 'Switch the user before CMD.');

  const app = df.all(stage, 'COPY').find((c) => c.sources.some((s) => ['.', './'].includes(s)));
  if (!app) t.fail('The app is copied', 'Keep the COPY of the project.');
  else t.ok(NODE.test(String(df.flag(app, 'chown') ?? '')), 'The app files belong to node',
    `"COPY ${app.rest}"${ctx.at(app.line)} makes root the owner: COPY ignores USER. Add --chown=node:node.`);

  const uploads = df.runs(stage, /uploads/);
  const made = uploads.find((r) => /\bmkdir\b|install\s+-d/.test(df.commandText(r)));
  if (!made) return t.fail('/app/uploads exists', 'Add a RUN that makes the uploads folder.');
  if (user && df.pos(stage, made) > df.pos(stage, user))
    return t.fail('The uploads folder is made while still root',
      `This mkdir${ctx.at(made.line)} runs as node, and /app belongs to root, so it fails with "Permission denied". Make the folder and give it to node before USER.`);
  const text = uploads.map((r) => df.commandText(r)).join('\n');
  t.ok(/chown\s+(-R\s+)?(node|1000)(:(node|1000))?\s+\S*uploads|install\s+-d\s+.*-o\s+node/.test(text), 'The uploads folder belongs to node',
    'mkdir as root makes a folder only root can write to. Change its owner to node in the same RUN.');
}
