export async function trackView(db, sku, day) {
  const views = db.collection('dailyViews');
  const doc = await views.findOne({ sku, day });
  if (doc) await views.updateOne({ sku, day }, { $set: { views: doc.views + 1 } });
  else await views.insertOne({ sku, day, views: 1 });
}

export async function addTag(db, sku, tag) {
  await db.collection('products').updateOne({ sku }, { $push: { tags: tag } });
}

export async function removeTag(db, sku, tag) {
  await db.collection('products').updateOne({ sku }, { $push: { tags: tag } });
}
