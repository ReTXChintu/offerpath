export async function createJobs(client) {
  await client.indices.create({
    index: 'jobs',
    settings: {
      analysis: {
        char_filter: {
          languages: {
            type: 'mapping',
            mappings: ['C++ => cplusplus', 'c++ => cplusplus', 'C# => csharp', 'c# => csharp'],
          },
        },
        filter: {
          english_stems: { type: 'stemmer', language: 'english' },
        },
        analyzer: {
          job_text: {
            type: 'custom',
            char_filter: ['languages'],
            tokenizer: 'standard',
            filter: ['lowercase', 'asciifolding', 'english_stems'],
          },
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
