export async function revenuePerMonth(client, { from, to, timeZone }) {
  const res = await client.search({
    index: 'orders',
    size: 0,
    query: { range: { placed: { gte: from, lte: to } } },
    aggs: {
      months: {
        date_histogram: { field: 'placed', calendar_interval: 'month', format: 'yyyy-MM' },
        aggs: { revenue: { sum: { field: 'total' } } },
      },
    },
  });
  return res.aggregations.months.buckets.map((b) => ({
    month: b.key_as_string,
    orders: b.doc_count,
    revenue: b.revenue.value,
  }));
}
