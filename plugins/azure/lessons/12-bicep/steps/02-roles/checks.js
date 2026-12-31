const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function check(ctx, t) {
  const d = ctx.bicep();
  if (!d) return;
  const identities = d.resources.filter((r) => /userAssignedIdentities$/i.test(r.type) && !r.existing);
  if (!t.ok(identities.length === 1 && identities[0].body.name === 'id-files-dev', 'There is an identity id-files-dev', `Found: ${identities.map((r) => r.body.name).join(', ') || 'none'}.`)) return;
  const [identity] = identities;
  t.ok(!d.resources.some((r) => /^Microsoft\.Storage/.test(r.type) && !r.existing), 'The storage account stays "existing"', 'This file would now create or change the storage account.');
  const roles = d.resources.filter((r) => /roleAssignments$/i.test(r.type) && !r.existing && r.condition);
  if (!t.equal(roles.length, 2, 'There are two role assignments')) return;
  const again = ctx.bicep({}, { quiet: true }).resources.filter((r) => /roleAssignments$/i.test(r.type)).map((r) => r.body.name);
  const names = roles.map((r) => r.body.name);
  t.ok(names.every((n) => GUID.test(n)), 'Their names are GUIDs', `"${names.find((n) => !GUID.test(n))}" is not one. There is a function that makes a GUID out of texts.`);
  t.ok(new Set(names).size === 2 && names.every((n) => again.includes(n)), 'Each has its own name, the same at every deployment');
  const principal = (r) => String(r.body.properties?.principalId ?? '');
  t.ok(roles.every((r) => principal(r) === `⟦${identity.symbol}.properties.principalId⟧`), 'They are for the principal of the identity', `One of them has the principalId ${principal(roles.find((r) => principal(r) !== `⟦${identity.symbol}.properties.principalId⟧`) ?? roles[0])}. An identity has a resource id, a client id and a principal id.`);
  t.ok(roles.every((r) => r.body.properties?.principalType === 'ServicePrincipal'), 'principalType is ServicePrincipal');
  const wanted = [
    ['2a2b9908-6ea1-4ae2-8e65-a410df84e7d1', /storageAccounts\/stfilesdev\/blobServices\/default\/containers\/uploads$/, 'Storage Blob Data Reader on the container uploads only'],
    ['8a0f0c08-91a1-4084-bc3d-661d67233fed', /storageAccounts\/stfilesdev\/queueServices\/default\/queues\/jobs$/, 'Storage Queue Data Message Processor on the queue jobs only'],
  ];
  for (const [id, scope, label] of wanted) {
    const r = roles.find((x) => String(x.body.properties?.roleDefinitionId).toLowerCase().endsWith(`/roledefinitions/${id}`));
    t.ok(r && scope.test(r.scope), label, r ? `Its scope is ${r.scope.replace(/^.*\/resourceGroups\//, '…/')}.` : 'No assignment has this role.');
  }
  t.equal(String(d.outputs.clientId ?? ''), `⟦${identity.symbol}.properties.clientId⟧`, 'The output clientId is the client id of the identity', d.outputs.clientId === undefined ? 'There is no output "clientId".' : undefined);
}
