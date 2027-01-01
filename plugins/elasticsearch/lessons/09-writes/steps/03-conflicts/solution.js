const MAX_TRIES = 10;

export async function addReview(client, sku, stars) {
  for (let attempt = 1; ; attempt++) {
    const res = await client.get({ index: 'products', id: sku });
    const product = res._source;

    const reviews = product.reviews + 1;
    const rating = (product.rating * product.reviews + stars) / reviews;

    try {
      await client.index({
        index: 'products',
        id: sku,
        document: { ...product, reviews, rating },
        if_seq_no: res._seq_no,
        if_primary_term: res._primary_term,
      });
      return { reviews, rating };
    } catch (err) {
      if (err.statusCode !== 409 || attempt === MAX_TRIES) throw err;
    }
  }
}
