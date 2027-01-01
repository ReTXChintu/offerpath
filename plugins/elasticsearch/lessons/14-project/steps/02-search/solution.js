const PAGE = 10;

export async function searchJobs(client, { text, country, skills = [], remote, minSalary, page = 1 } = {}) {
  const filter = skills.map((skill) => ({ term: { skills: skill } }));
  if (remote) filter.push({ term: { remote: true } });
  if (minSalary !== undefined) filter.push({ range: { salary_max: { gte: minSalary } } });

  const words = text
    ? {
        multi_match: {
          query: text,
          fields: ['title^3', 'description'],
          operator: 'and',
          fuzziness: 'AUTO',
          tie_breaker: 0.3,
        },
      }
    : { match_all: {} };
  const inCountry = country ? { term: { country } } : { match_all: {} };

  const res = await client.search({
    index: 'jobs',
    from: (page - 1) * PAGE,
    size: PAGE,
    query: { bool: { must: [words], filter } },
    post_filter: inCountry,
    sort: ['_score', { posted: 'desc' }, { id: 'asc' }],
    aggs: {
      countries: { terms: { field: 'country', size: 50 } },
      chosen: {
        filter: inCountry,
        aggs: { skills: { terms: { field: 'skills', size: 50 } } },
      },
    },
    highlight: {
      pre_tags: ['<mark>'],
      post_tags: ['</mark>'],
      encoder: 'html',
      fields: { description: { number_of_fragments: 1 } },
    },
  });

  const facet = (agg) => agg.buckets.map((b) => ({ value: b.key, count: b.doc_count }));
  return {
    total: res.hits.total.value,
    jobs: res.hits.hits.map((hit) => ({
      id: hit._id,
      title: hit._source.title,
      highlight: hit.highlight?.description?.[0] ?? null,
    })),
    facets: {
      countries: facet(res.aggregations.countries),
      skills: facet(res.aggregations.chosen.skills),
    },
  };
}
