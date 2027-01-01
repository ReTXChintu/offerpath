export async function migrate(client, { target, settings, mappings }) {
  await client.indices.create({ index: target, settings, mappings });
  await client.reindex({ source: { index: 'products' }, dest: { index: target } });
  await client.indices.deleteAlias({ index: '_all', name: 'products' });
  await client.indices.putAlias({ index: target, name: 'products' });
}
