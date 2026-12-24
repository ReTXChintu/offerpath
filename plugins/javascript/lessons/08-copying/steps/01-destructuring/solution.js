function parseQuery({
  page = 1,
  pageSize = 20,
  sort: { field = 'createdAt', dir = 'desc' } = {},
  ...filters
} = {}) {
  return { page, pageSize, field, dir, filters };
}
