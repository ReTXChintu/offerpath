export async function migrate(client, { target, settings, mappings }) {
  const [old] = Object.keys(await client.indices.getAlias({ name: 'products' }));

  await client.indices.create({ index: target, settings, mappings });
  try {
    await client.reindex({ source: { index: old }, dest: { index: target }, refresh: true });

    const before = await client.count({ index: old });
    const after = await client.count({ index: target });
    if (before.count !== after.count) {
      throw new Error(`Only ${after.count} of ${before.count} documents were copied`);
    }

    await client.indices.updateAliases({
      actions: [
        { remove: { index: old, alias: 'products' } },
        { add: { index: target, alias: 'products' } },
      ],
    });
  } catch (err) {
    await client.indices.delete({ index: target });
    throw err;
  }
  return old;
}
