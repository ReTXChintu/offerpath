export async function createSuggest(client) {
  await client.indices.create({
    index: 'suggest',
    settings: {
      analysis: {
        filter: {
          beginnings: { type: 'edge_ngram', min_gram: 2, max_gram: 15 },
        },
        analyzer: {
          autocomplete: { type: 'custom', tokenizer: 'standard', filter: ['lowercase', 'beginnings'] },
        },
      },
    },
    mappings: {
      properties: {
        name: { type: 'text', analyzer: 'autocomplete' },
      },
    },
  });
}

export async function suggest(client, typed) {
  const res = await client.search({
    index: 'suggest',
    query: { match: { name: typed } },
  });
  return res.hits.hits.map((hit) => hit._source.name);
}
