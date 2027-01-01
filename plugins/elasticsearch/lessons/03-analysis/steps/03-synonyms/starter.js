export async function createJobs(client) {
  await client.indices.create({
    index: 'jobs',
    settings: {
      analysis: {
        filter: {
          job_synonyms: { type: 'synonym_graph', synonyms: [] },
        },
      },
    },
    mappings: {
      properties: {
        title: { type: 'text' },
      },
    },
  });
}
