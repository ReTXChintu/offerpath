export async function searchJobs(client, { text, country, skills = [], remote, minSalary, page = 1 } = {}) {
  const res = await client.search({
    index: 'jobs',
    size: 10,
    query: text ? { match: { title: text } } : { match_all: {} },
  });

  return {
    total: res.hits.total.value,
    jobs: res.hits.hits.map((hit) => ({
      id: hit._id,
      title: hit._source.title,
      highlight: null,
    })),
    facets: { countries: [], skills: [] },
  };
}
