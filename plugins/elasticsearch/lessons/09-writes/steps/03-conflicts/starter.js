export async function addReview(client, sku, stars) {
  const res = await client.get({ index: 'products', id: sku });
  const product = res._source;

  const reviews = product.reviews + 1;
  const rating = (product.rating * product.reviews + stars) / reviews;

  await client.index({
    index: 'products',
    id: sku,
    document: { ...product, reviews, rating },
  });
  return { reviews, rating };
}
