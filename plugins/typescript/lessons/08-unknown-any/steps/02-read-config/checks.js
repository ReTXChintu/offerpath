export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  t.ok(!uses(ctx.source, /\bany\b|\bas\s+\w/), 'No `any` and no `as` casts', 'Keep the parsed value unknown and narrow it with checks.');
  const mod = loadTs(ctx, t, ['readConfig']);
  if (!mod) return;
  const ok = attempt(() => mod.readConfig('{"port":8080,"host":"api.local"}'));
  eq(t, ok.error ? `threw: ${ok.error.message}` : ok.value, { port: 8080, host: 'api.local' }, 'A good config is returned');
  const dflt = attempt(() => mod.readConfig('{"port":3000}'));
  eq(t, dflt.error ? `threw: ${dflt.error.message}` : dflt.value, { port: 3000, host: 'localhost' }, "A missing host becomes 'localhost'");
  const bad = [
    ['"just text"', 'Invalid config', 'a string instead of an object'],
    ['null', 'Invalid config', 'null'],
    ['{"port":"8080"}', 'Invalid config: port', 'a port given as a string'],
    ['{"port":80.5}', 'Invalid config: port', 'a port that is not an integer'],
    ['{"port":70000}', 'Invalid config: port', 'a port above 65535'],
    ['{}', 'Invalid config: port', 'no port'],
    ['{"port":80,"host":""}', 'Invalid config: host', 'an empty host'],
    ['{"port":80,"host":42}', 'Invalid config: host', 'a host that is a number'],
  ];
  for (const [json, message, what] of bad) {
    const r = attempt(() => mod.readConfig(json));
    if (!r.error) t.fail(`Refuses ${what}`, `readConfig('${json}') returned ${show(r.value)}. It should throw Error('${message}').`);
    else eq(t, r.error.message, message, `Refuses ${what}`);
  }
}
