export default async function check(ctx, t) {
  const dev = ctx.bicep();
  if (!dev) return;
  const param = (n) => dev.params.find((p) => p.name === n);
  const accounts = dev.resources.filter((r) => r.type === 'Microsoft.Storage/storageAccounts' && !r.existing);
  if (!t.equal(accounts.length, 1, 'There is one storage account')) return;
  const [account] = accounts;
  t.ok(param('location')?.hasDefault && account.body.location === 'centralindia' && ctx.bicep({ location: 'westeurope' })?.resources.find((r) => r.type === account.type)?.body.location === 'westeurope',
    'The parameter location decides where, by default as the resource group', param('location') ? 'The storage account doesn’t use the parameter location.' : 'There is no parameter "location" with a default value.');
  t.equal([param('env')?.value, [...(param('env')?.allowed ?? [])].sort()], ['dev', ['dev', 'prod']], 'env may be dev or prod, and is dev by default');
  const { name } = account.body;
  t.ok(/^[a-z0-9]{3,24}$/.test(name), 'The name is valid', `"${name}" has ${name.length} characters. Allowed are 3 to 24 lower-case letters and digits.`);
  const prod = ctx.bicep({ env: 'prod' });
  if (!prod) return;
  const inProd = prod.resources.find((r) => r.type === account.type);
  t.ok(/^[a-z0-9]{3,24}$/.test(inProd.body.name), 'Also in prod', `"${inProd.body.name}" has ${inProd.body.name.length} characters.`);
  const other = ctx.bicep({}, { group: 'rg-other-team' })?.resources.find((r) => r.type === account.type)?.body.name;
  t.ok(other !== name, 'Another resource group gets another name', `In every resource group of the world the account would be called "${name}", and only the first deployment works.`);
  t.equal(ctx.bicep().resources.find((r) => r.type === account.type).body.name, name, 'The same resource group always gets the same name');
  t.equal([account.body.kind, account.body.sku?.name, inProd.body.sku?.name], ['StorageV2', 'Standard_LRS', 'Standard_ZRS'], 'StorageV2, with LRS in dev and ZRS in prod');
  const { allowBlobPublicAccess, allowSharedKeyAccess, minimumTlsVersion } = account.body.properties ?? {};
  t.equal({ allowBlobPublicAccess, allowSharedKeyAccess, minimumTlsVersion }, { allowBlobPublicAccess: false, allowSharedKeyAccess: false, minimumTlsVersion: 'TLS1_2' }, 'No public blobs, no shared keys, TLS 1.2');
  const box = dev.resources.find((r) => /\/containers$/i.test(r.type) && !r.existing);
  t.equal(box?.id.split('/storageAccounts/')[1], `${name}/blobServices/default/containers/uploads`, 'The container uploads belongs to this account', box ? undefined : 'There is no resource of the type Microsoft.Storage/storageAccounts/blobServices/containers.');
  t.ok(box && [undefined, 'None'].includes(box.body.properties?.publicAccess), 'And it is private');
  t.equal(dev.outputs.blobUrl, `https://${name}.blob.core.windows.net/`, 'The output blobUrl is the address of the blob service');
}
