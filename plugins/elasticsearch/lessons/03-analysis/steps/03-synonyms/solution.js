export async function createJobs(client) {
  await client.indices.create({
    index: 'jobs',
    settings: {
      analysis: {
        filter: {
          job_synonyms: {
            type: 'synonym_graph',
            synonyms: ['js, javascript', 'k8s, kubernetes', 'ml, machine learning'],
          },
        },
        analyzer: {
          job_search: {
            type: 'custom',
            tokenizer: 'standard',
            filter: ['lowercase', 'job_synonyms'],
          },
        },
      },
    },
    mappings: {
      properties: {
        title: { type: 'text', analyzer: 'standard', search_analyzer: 'job_search' },
      },
    },
  });
}
