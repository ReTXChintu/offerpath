const formMessage = (ctx, ins) =>
  ins.looksJson
    ? `${ins.cmd} looks like a JSON array but is not valid JSON${ctx.at(ins.line)} (single quotes?), so Docker runs it through /bin/sh. Use double quotes.`
    : `${ins.cmd} ${ins.shell}${ctx.at(ins.line)} is shell form: /bin/sh becomes PID 1 and does not pass SIGTERM on.`;

export default async function check(ctx, t) {
  const d = ctx.dockerfile();
  if (!d) return;
  const { df } = ctx;
  const stage = df.finalStage(d);

  const apk = df.runs(stage, /\bapk\s+add\b/).find((r) => /\btini\b/.test(df.commandText(r)));
  t.ok(apk, 'tini is installed with apk', 'Add a RUN that installs the tini package with apk add.');
  if (apk) t.ok(/--no-cache\b/.test(df.commandText(apk)), 'apk keeps no package index',
    `Add --no-cache to apk add${ctx.at(apk.line)}, so the package index is not stored in the layer.`);

  const ep = df.last(stage, 'ENTRYPOINT');
  if (!ep) t.fail('tini is the ENTRYPOINT', 'Add an ENTRYPOINT that runs /sbin/tini --.');
  else if (ep.form !== 'exec') t.fail('ENTRYPOINT is in exec form', formMessage(ctx, ep));
  else t.equal(ep.json, ['/sbin/tini', '--'], 'ENTRYPOINT is /sbin/tini --',
    `ENTRYPOINT is ${JSON.stringify(ep.json)}. tini lives at /sbin/tini on Alpine; the -- ends tini's own options.`);

  const cmd = df.last(stage, 'CMD');
  if (!cmd) return t.fail('CMD starts the app', 'Add a CMD that runs node src/server.js.');
  if (cmd.form !== 'exec') return t.fail('CMD is in exec form', formMessage(ctx, cmd));
  t.ok(!cmd.json.includes('npm'), 'CMD runs node, not npm',
    'npm start adds one more process between tini and node; the Node.js Docker guide advises running node directly.');
  t.equal(cmd.json, ['node', 'src/server.js'], 'CMD is node src/server.js');
}
