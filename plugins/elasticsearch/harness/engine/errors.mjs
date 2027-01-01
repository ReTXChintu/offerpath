// Errors in Elasticsearch's own shape and words. Everything the model refuses
// because it isn't modelled says so with the type `not_in_this_lab`.

export class EsError extends Error {
  /** `extra` goes into the error object next to type and reason (index, line, caused_by…). */
  constructor(status, type, reason, extra = {}) {
    super(reason);
    this.status = status;
    this.type = type;
    this.extra = extra;
  }
  /** The error object without the wrapper: also what a bulk item carries. */
  cause() {
    return { type: this.type, reason: this.message, ...this.extra };
  }
  body() {
    const { root_cause, ...cause } = this.cause();
    const { caused_by: _, ...root } = cause;
    return { error: { root_cause: root_cause ?? [root], ...cause }, status: this.status };
  }
}

export const illegal = (reason, extra) => new EsError(400, 'illegal_argument_exception', reason, extra);
export const parsing = (reason, extra) => new EsError(400, 'parsing_exception', reason, extra);
export const xcontent = (reason, extra) => new EsError(400, 'x_content_parse_exception', reason, extra);

/** Something real Elasticsearch has and this model doesn't. */
export const notModelled = (what, instead = '') =>
  new EsError(400, 'not_in_this_lab', `Real Elasticsearch has ${what}, but this lab's model of it does not.${instead ? ` ${instead}` : ''}`);

export const noSuchIndex = (index) =>
  new EsError(404, 'index_not_found_exception', `no such index [${index}]`, {
    'resource.type': 'index_or_alias',
    'resource.id': index,
    index_uuid: '_na_',
    index,
  });

/** A query or aggregation that failed on the shards: how _search reports it. */
export function shardFailure(error, index, phase = 'query') {
  const cause = error.cause();
  const e = new EsError(error.status ?? 400, 'search_phase_execution_exception', 'all shards failed', {
    phase,
    grouped: true,
    failed_shards: [{ shard: 0, index, node: 'lab-node-1', reason: cause }],
  });
  const { caused_by: inner, ...root } = cause;
  e.extra.root_cause = [root];
  if (cause.type === 'illegal_argument_exception') e.extra.caused_by = { ...root, caused_by: root };
  else if (['exception', 'parse_exception'].includes(inner?.type)) Object.assign(e.extra, { root_cause: [inner], caused_by: inner });
  return e;
}
