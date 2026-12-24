export async function trackView(db, sku, day) {
  await db
    .collection('dailyViews')
    .updateOne({ sku, day }, { $inc: { views: 1 } }, { upsert: true });
}

export async function addTag(db, sku, tag) {
  await db.collection('products').updateOne({ sku }, { $addToSet: { tags: tag } });
}

export async function removeTag(db, sku, tag) {
  await db.collection('products').updateOne({ sku }, { $pull: { tags: tag } });
}
