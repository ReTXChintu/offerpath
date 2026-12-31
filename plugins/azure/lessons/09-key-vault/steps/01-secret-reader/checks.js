import { DefaultAzureCredential } from '@azure/identity';
import { SecretClient } from '@azure/keyvault-secrets';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createSecretReader']);
  if (!mod) return;
  const cloud = await ctx.cloud();
  const app = cloud.identity('app');
  const grant = () => cloud.assign(app, 'Key Vault Secrets User', cloud.scope.vault);
  grant();
  cloud.runAs(app);
  cloud.setSecret('partner-key', 'alpha');
  cloud.setSecret('other-key', 'one');
  // The vault of this lab is not at …vault.azure.net, which the client would otherwise insist on.
  const client = new SecretClient(cloud.url.vault, new DefaultAzureCredential(), { disableChallengeResourceVerification: true, retryOptions: { maxRetries: 0 } });
  await client.getSecret('other-key');
  let time = 1_000_000;
  const reads = async (fn) => {
    const from = cloud.requests.length;
    const r = await ctx.attempt(fn);
    return { ...r, calls: cloud.requests.slice(from).filter((x) => x.service === 'vault' && x.status !== 401).length };
  };
  const made = await ctx.attempt(() => mod.createSecretReader(client, { ttlMs: 60_000, now: () => time }));
  if (!ctx.finished(t, made, 'It makes a reader')) return;
  const read = made.value;

  const many = await reads(() => Promise.all(Array.from({ length: 20 }, () => read('partner-key'))));
  if (!ctx.finished(t, many, 'Twenty callers get the value')) return;
  t.ok(many.value.every((v) => v === 'alpha'), 'Twenty callers get the value', `They got ${ctx.show(many.value[0])}. The answer of getSecret is an object; the secret is in it.`);
  t.equal(many.calls, 1, 'Twenty callers at the same moment make one call', `The vault was asked ${many.calls} times.`);
  time += 59_000;
  const fresh = await reads(() => read('partner-key'));
  t.equal([fresh.value, fresh.calls], ['alpha', 0], 'Within the time it answers from memory');
  t.equal((await reads(() => read('other-key'))).value, 'one', 'Another name has its own value');

  cloud.setSecret('partner-key', 'beta');
  time += 2000;
  const rotated = await reads(() => read('partner-key'));
  t.equal([rotated.value, rotated.calls], ['beta', 1], 'After the time it reads again and finds the rotated secret');

  cloud.unassignAll();
  time += 61_000;
  const down = await reads(() => read('partner-key'));
  t.equal(down.value, 'beta', 'When the vault refuses, the last value still helps', down.error ? `It rejected: ${ctx.describe(down.error)}` : undefined);
  const none = await reads(() => read('never-read'));
  t.ok(none.error, 'Without an old value, it rejects', `It resolved with ${ctx.show(none.value)}.`);
  grant();
  cloud.setSecret('partner-key', 'gamma');
  cloud.setSecret('never-read', 'now');
  t.equal((await reads(() => read('partner-key'))).value, 'gamma', 'The next call tries again after a failed refresh', 'It still gives the old value although the vault answers again.');
  const later = await reads(() => read('never-read'));
  t.equal(later.value, 'now', 'And after a failed first read too', later.error && `It rejected: ${ctx.describe(later.error)} Was the failed promise kept?`);
}
