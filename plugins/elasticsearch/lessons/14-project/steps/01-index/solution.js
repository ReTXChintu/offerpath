const languages = ['C++ => cplusplus', 'c++ => cplusplus', 'C# => csharp', 'c# => csharp'];
const words = { type: 'text', analyzer: 'job_text', search_analyzer: 'job_search' };

export const jobsIndex = {
  settings: {
    analysis: {
      char_filter: {
        languages: { type: 'mapping', mappings: languages },
      },
      filter: {
        english_stems: { type: 'stemmer', language: 'english' },
        job_synonyms: { type: 'synonym_graph', synonyms: ['js, javascript', 'k8s, kubernetes'] },
        beginnings: { type: 'edge_ngram', min_gram: 2, max_gram: 15 },
      },
      analyzer: {
        job_text: {
          type: 'custom',
          char_filter: ['languages'],
          tokenizer: 'standard',
          filter: ['lowercase', 'asciifolding', 'english_stems'],
        },
        job_search: {
          type: 'custom',
          char_filter: ['languages'],
          tokenizer: 'standard',
          filter: ['lowercase', 'asciifolding', 'job_synonyms', 'english_stems'],
        },
        suggest: {
          type: 'custom',
          tokenizer: 'standard',
          filter: ['lowercase', 'asciifolding', 'beginnings'],
        },
        suggest_search: {
          type: 'custom',
          tokenizer: 'standard',
          filter: ['lowercase', 'asciifolding'],
        },
      },
    },
  },
  mappings: {
    dynamic: 'strict',
    properties: {
      id: { type: 'keyword' },
      title: {
        ...words,
        fields: {
          raw: { type: 'keyword' },
          suggest: { type: 'text', analyzer: 'suggest', search_analyzer: 'suggest_search' },
        },
      },
      company: { ...words, fields: { raw: { type: 'keyword' } } },
      city: { type: 'keyword' },
      country: { type: 'keyword' },
      remote: { type: 'boolean' },
      salary_min: { type: 'integer' },
      salary_max: { type: 'integer' },
      skills: { type: 'keyword' },
      posted: { type: 'date' },
      updated: { type: 'date' },
      applicants: { type: 'integer' },
      description: words,
    },
  },
};
