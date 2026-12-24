// TODO 1: select only id, title and views
// TODO 2: where published = true AND views >= 100
// TODO 3: order by views, highest first
const rows = await db.select().from(posts);
return rows;
