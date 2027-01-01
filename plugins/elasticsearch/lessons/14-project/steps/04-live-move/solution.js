export async function moveJobs(client, { target, definition }) {
  const [old] = Object.keys(await client.indices.getAlias({ name: 'jobs' }));
  // A minute earlier: the clocks of two servers are never exactly the same.
  const since = new Date(Date.now() - 60_000).toISOString();

  const copy = async (query) => {
    // A copy reads like a search: only what was refreshed.
    await client.indices.refresh({ index: old });
    await client.reindex({
      source: { index: old, query },
      dest: { index: target, version_type: 'external' },
      conflicts: 'proceed',
      refresh: true,
    });
  };

  await client.indices.create({ index: target, ...definition });
  await copy({ match_all: {} });

  await client.indices.updateAliases({
    actions: [
      { remove: { index: old, alias: 'jobs' } },
      { add: { index: target, alias: 'jobs' } },
    ],
  });

  await copy({ range: { updated: { gte: since } } });
  return old;
}
