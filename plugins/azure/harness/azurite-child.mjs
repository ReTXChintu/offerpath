// Azurite in a process of its own (services.mjs starts it): blob, queue and
// table servers on free ports of 127.0.0.1, in memory. It ends with the helper:
// when the channel to its parent closes, it exits.
//
// Any account called lab… exists here, with the development key Microsoft
// publishes for Azurite. That gives every check an empty storage account.
import { pathToFileURL } from 'node:url';

export const LAB_ACCOUNT = /^lab[a-z0-9]{3,21}$/;

async function main() {
  const az = await import(pathToFileURL(process.argv[2]).href);
  const known = az.Accounts.prototype.getAccount;
  az.Accounts.prototype.getAccount = function getAccount(name) {
    const dev = known.call(this, 'devstoreaccount1');
    return LAB_ACCOUNT.test(name) ? { ...dev, name } : known.call(this, name);
  };
  const HOST = '127.0.0.1';
  const memory = { enableAccessLog: false, enableDebugLog: false, isMemoryPersistence: true };
  // Azurite's settings are positional; these are ordinary fields once it is made.
  const make = (Config) => Object.assign(new Config(HOST, 0), memory);
  const servers = [
    new az.Blob(make(az.BlobConfig)),
    new az.Queue(make(az.QueueConfig)),
    new az.Table(make(az.TableConfig)),
  ];
  for (const s of servers) await s.start();
  const [blob, queue, table] = servers.map((s) => s.getHttpServerAddress());
  process.send({ blob, queue, table, delegationSeed: az.USERDELEGATIONKEY_SIGNING_SEED });
}

if (process.send) {
  process.on('disconnect', () => process.exit(0));
  main().catch((e) => process.send({ error: String(e?.message ?? e) }, () => process.exit(1)));
}
