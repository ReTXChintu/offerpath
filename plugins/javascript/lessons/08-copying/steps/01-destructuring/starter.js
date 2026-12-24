function parseQuery(query) {
  return {
    page: query.page || 1,
    pageSize: query.pageSize || 20,
    field: query.sort.field,
    dir: query.sort.dir,
    filters: query,
  };
}
