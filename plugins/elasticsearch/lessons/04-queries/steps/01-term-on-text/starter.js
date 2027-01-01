async function run(client, query) {
  const res = await client.search({ index: 'products', size: 50, query });
  return res.hits.hits.map((hit) => hit._source.sku);
}

export const findByName = (client, text) => run(client, { term: { name: text } });

export const findByBrand = (client, brand) => run(client, { term: { 'brand.keyword': brand } });

export const findByTags = (client, tags) => run(client, { match: { tags: tags.join(' ') } });
