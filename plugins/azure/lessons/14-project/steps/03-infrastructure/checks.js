const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function check(ctx, t) {
  const d = ctx.bicep();
  if (!d) return;
  const live = d.resources.filter((r) => !r.existing && r.condition);
  const one = (type, what) => {
    const list = live.filter((r) => r.type.toLowerCase() === type.toLowerCase());
    return t.ok(list.length === 1, `There is one ${what}`, `There are ${list.length}.`) ? list[0] : null;
  };
  const storage = one('Microsoft.Storage/storageAccounts', 'storage account');
  const app = one('Microsoft.Web/sites', 'function app');
  const identity = one('Microsoft.ManagedIdentity/userAssignedIdentities', 'identity');
  if (!storage || !app || !identity) return;
  t.equal(storage.body.properties?.allowSharedKeyAccess, false, 'The storage account refuses shared keys');
  t.equal(identity.body.name, 'id-files-dev', 'The identity is called id-files-<env>');
  const keys = Object.keys(app.body.identity?.userAssignedIdentities ?? {});
  t.ok(/UserAssigned/.test(app.body.identity?.type ?? '') && keys.some((k) => k.toLowerCase() === identity.id.toLowerCase()), 'It is attached to the function app', keys.length ? `The function app has ${keys[0]}, which is not the resource id of the identity.` : 'The function app has no user-assigned identity.');

  const mine = `⟦${identity.symbol}.properties.principalId⟧`;
  const all = live.filter((r) => /roleAssignments$/i.test(r.type));
  const roles = all.filter((r) => String(r.body.properties?.principalId) === mine);
  t.ok(all.length === roles.length, 'Every role assignment is for the principal of the identity', `One is for ${all.find((r) => !roles.includes(r))?.body.properties?.principalId}.`);
  t.ok(roles.every((r) => r.scope.toLowerCase().startsWith(storage.id.toLowerCase())), 'Their scope is the storage account', 'Without a scope, they count for the whole resource group.');
  t.ok(roles.length > 0 && roles.every((r) => r.body.properties?.principalType === 'ServicePrincipal'), 'principalType is ServicePrincipal');
  const again = ctx.bicep({}, { quiet: true }).resources.map((r) => r.body?.name);
  const names = roles.map((r) => r.body.name);
  t.ok(names.length > 0 && names.every((n) => GUID.test(n) && again.includes(n)) && new Set(names).size === names.length, 'Each has a GUID of its own as its name, the same at every deployment', names.length ? `The names are ${names.join(', ')}.` : 'There are no role assignments for the identity.');
  const can = async (what) => {
    for (const r of roles) if (await ctx.roleAllows(String(r.body.properties?.roleDefinitionId).split('/').at(-1), what)) return true;
    return false;
  };
  const able = {};
  for (const what of ['readBlob', 'writeBlob', 'ownBlob', 'addMessage', 'takeMessage', 'readRow', 'writeRow']) able[what] = await can(what);
  t.ok(Object.values(able).every(Boolean), 'With its roles, the app can use blobs, the queue and the table', `Missing: ${Object.keys(able).filter((k) => !able[k]).join(', ')}.`);

  const list = app.body.properties?.siteConfig?.appSettings;
  if (!t.ok(Array.isArray(list) && list.every((s) => s && 'name' in s && 'value' in s), 'The app settings are a list of { name, value }')) return;
  const settings = Object.fromEntries(list.map((s) => [s.name, String(s.value)]));
  const client = `⟦${identity.symbol}.properties.clientId⟧`;
  const url = (service) => `https://${storage.body.name}.${service}.core.windows.net/`;
  const want = {
    AzureWebJobsStorage__accountName: storage.body.name,
    AzureWebJobsStorage__credential: 'managedidentity',
    AzureWebJobsStorage__clientId: client,
    AZURE_CLIENT_ID: client,
    FILES_BLOB_URL: url('blob'),
    FILES_QUEUE_URL: url('queue'),
    FILES_TABLE_URL: url('table'),
  };
  const trim = (v) => v?.replace(/\/$/, '');
  const wrong = Object.keys(want).filter((k) => trim(settings[k]) !== trim(want[k]));
  t.ok(!wrong.length, 'The settings tell the host and your code where to go and who they are', wrong.map((k) => (settings[k] === undefined ? `${k} is missing` : `${k} is ${settings[k]}`)).join('; '));
  t.ok(!('AzureWebJobsStorage' in settings), 'The old connection string is gone', 'AzureWebJobsStorage is still there, and it wins over the settings with the double underscore.');
  const auth = app.body.properties?.functionAppConfig?.deployment?.storage?.authentication ?? {};
  t.ok(auth.type === 'UserAssignedIdentity' && String(auth.userAssignedIdentityResourceId).toLowerCase() === identity.id.toLowerCase(), 'The deployment container is read with the identity, too', `Its authentication is ${ctx.show(auth)}.`);
  const secrets = [...ctx.secretsIn(d.resources.map((r) => r.body)), ...ctx.secretsIn(d.outputs)];
  t.equal(secrets.length, 0, 'No key is left anywhere in the file', `There is still ${secrets[0]}.`);
  t.ok(app.refs.has(identity.symbol) && app.refs.has(storage.symbol), 'Azure knows the order: storage and identity first, then the app');
}
