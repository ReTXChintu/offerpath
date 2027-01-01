export async function moveJobs(client, { target, definition }) {
  const [old] = Object.keys(await client.indices.getAlias({ name: 'jobs' }));

  await client.indices.create({ index: target, ...definition });
  await client.reindex({ source: { index: old }, dest: { index: target }, refresh: true });
  await client.indices.updateAliases({
    actions: [
      { remove: { index: old, alias: 'jobs' } },
      { add: { index: target, alias: 'jobs' } },
    ],
  });
  return old;
}
