const SUB = '/subscriptions/1b2c3d4e-0000-4000-8000-00000000aaaa';
const GROUP = `${SUB}/resourceGroups/rg-files`;
const ACCOUNT = `${GROUP}/providers/Microsoft.Storage/storageAccounts/stfiles`;

export default async function check(ctx, t) {
  const mod = await ctx.load(['isInScope', 'resourceGroupOf']);
  if (!mod) return;
  const { isInScope, resourceGroupOf } = mod;
  t.equal([isInScope(SUB, ACCOUNT), isInScope(GROUP, ACCOUNT), isInScope(ACCOUNT, ACCOUNT)], [true, true, true], 'A subscription, a group and the resource itself are scopes of the resource');
  t.equal([isInScope(ACCOUNT, GROUP), isInScope(`${SUB}/resourceGroups/rg-other`, ACCOUNT)], [false, false], 'A child does not hold its parent, nor another group');
  t.equal(isInScope(GROUP, ACCOUNT.replace('rg-files', 'rg-files-dev')), false, 'rg-files does not hold what is in rg-files-dev', 'A role on rg-files would reach into rg-files-dev. Compare whole parts between the slashes.');
  t.equal([isInScope(GROUP.toLowerCase(), ACCOUNT), isInScope(GROUP, ACCOUNT.toUpperCase())], [true, true], 'Upper and lower case make no difference');
  t.equal([isInScope(`${GROUP}/`, ACCOUNT), isInScope(`${GROUP}/`, GROUP), isInScope('/', ACCOUNT)], [true, true, true], 'A "/" at the end changes nothing, and "/" holds everything');
  t.equal(resourceGroupOf(ACCOUNT), 'rg-files', 'resourceGroupOf finds the group');
  t.equal(resourceGroupOf(ACCOUNT.replace('resourceGroups', 'resourcegroups').replace('rg-files', 'RG-Files')), 'RG-Files', 'Also when the id says "resourcegroups", with the name as it was written');
  t.equal([resourceGroupOf(SUB), resourceGroupOf(`${SUB}/providers/Microsoft.Authorization/roleDefinitions/x`)], [null, null], 'null for ids without a group');
}
