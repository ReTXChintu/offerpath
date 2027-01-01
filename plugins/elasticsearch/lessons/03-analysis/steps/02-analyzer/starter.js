export async function createJobs(client) {
  await client.indices.create({
    index: 'jobs',
    settings: {
      analysis: {
        analyzer: {
          job_text: { type: 'custom', tokenizer: 'standard', filter: [] },
        },
      },
    },
    mappings: {
      properties: {
        title: { type: 'text', analyzer: 'job_text' },
      },
    },
  });
}
