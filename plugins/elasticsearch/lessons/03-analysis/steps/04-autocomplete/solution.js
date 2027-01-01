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
        name: { type: 'text', analyzer: 'autocomplete', search_analyzer: 'standard' },
      },
    },
  });
}

export async function suggest(client, typed) {
  const res = await client.search({
    index: 'suggest',
    size: 5,
    query: { match: { name: { query: typed, operator: 'and' } } },
  });
  return res.hits.hits.map((hit) => hit._source.name);
}
