export default async function check(ctx, t) {
  const d = ctx.dockerfile();
  if (!d) return;
  const { df } = ctx;
  const stage = df.finalStage(d);
  const img = stage.parsedImage;
  t.ok(!df.floatingTag(img), 'The base image has a fixed tag',
    `"FROM ${stage.image}" means ${img.repo}:latest, which changes under you${ctx.at(stage.line)}. Pin a tag, like node:22-alpine.`);
  t.ok(img.name === 'node' && /^22(\.\d+)*-alpine/.test(img.tag ?? ''), 'It starts from Node 22 on Alpine',
    `Expected node:22-alpine (or a more exact 22.x alpine tag), got "${stage.image}".`);

  const workdir = df.last(stage, 'WORKDIR');
  const firstCopy = df.all(stage, 'COPY')[0];
  t.ok(workdir?.value === '/app', 'WORKDIR is /app',
    workdir ? `WORKDIR is "${workdir.value}"${ctx.at(workdir.line)}. Use /app.` : 'There is no WORKDIR. Without it, files land in / next to the system folders.');
  t.ok(workdir && firstCopy && df.pos(stage, workdir) < df.pos(stage, firstCopy), 'WORKDIR comes before the COPY',
    'Set WORKDIR right after FROM, so COPY and RUN work inside /app.');

  const install = df.runs(stage, /\bnpm\s+(ci|install|i)\b/)[0];
  const text = df.commandText(install);
  t.ok(install && /\bnpm\s+ci\b/.test(text), 'It installs with npm ci',
    install ? `"${text.trim()}"${ctx.at(install.line)}: npm install may change the lock file. npm ci installs exactly what package-lock.json says.` : 'No RUN installs the dependencies.');
  t.ok(/--omit[= ]dev\b/.test(text), 'devDependencies are left out',
    'Add --omit=dev to npm ci: the running API does not need test and build tools.');

  const expose = df.last(stage, 'EXPOSE');
  t.ok(expose?.ports.some((p) => p.split('/')[0] === '3000'), 'Port 3000 is documented with EXPOSE',
    'Add EXPOSE 3000. It documents the port; docker run -p still publishes it.');

  const cmd = df.last(stage, 'CMD');
  if (!cmd) return t.fail('CMD starts the app', 'There is no CMD, so the container would not know what to run.');
  if (cmd.form !== 'exec')
    return t.fail('CMD is in exec form', cmd.looksJson
      ? `CMD looks like a JSON array but is not valid JSON${ctx.at(cmd.line)}, so Docker runs it as a shell command. JSON needs double quotes.`
      : `CMD ${cmd.shell}${ctx.at(cmd.line)} is shell form: /bin/sh starts first. Write it as a JSON array.`);
  t.equal(cmd.json, ['node', 'src/server.js'], 'CMD runs node src/server.js',
    `CMD is ${JSON.stringify(cmd.json)}. Run node directly with the script: no npm in between.`);
}
