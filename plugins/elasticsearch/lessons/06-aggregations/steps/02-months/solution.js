export async function revenuePerMonth(client, { from, to, timeZone }) {
  const res = await client.search({
    index: 'orders',
    size: 0,
    // Before the month after `to`: "2026-06||+1M" is 1 July.
    query: { range: { placed: { gte: from, lt: `${to}||+1M`, time_zone: timeZone } } },
    aggs: {
      months: {
        date_histogram: {
          field: 'placed',
          calendar_interval: 'month',
          format: 'yyyy-MM',
          time_zone: timeZone,
          extended_bounds: { min: from, max: to },
        },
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
