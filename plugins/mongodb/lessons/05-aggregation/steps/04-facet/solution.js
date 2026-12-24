export async function searchPage(db, category) {
  const [result] = await db
    .collection('products')
    .aggregate([
      { $match: { category } },
      {
        $facet: {
          items: [
            { $sort: { price: 1, name: 1 } },
            { $limit: 5 },
            { $project: { _id: 0, name: 1, price: 1 } },
          ],
          total: [{ $count: 'n' }],
          tags: [{ $unwind: '$tags' }, { $sortByCount: '$tags' }],
        },
      },
    ])
    .toArray();
  return { items: result.items, total: result.total[0]?.n ?? 0, tags: result.tags };
}
