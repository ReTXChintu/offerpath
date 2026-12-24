// A small stand-in for graphql-yoga, so the GraphQL playground's checks run in
// QuickJS (no fetch, no streams). It keeps what the lessons depend on:
// - POST /graphql with a JSON body, run in memory through yoga.fetch(url, init);
// - status codes as yoga answers them: 400 for parse and validation errors
//   (200 with "Accept: application/json"), 500 when the context fails before
//   execution, 200 once execution started, and plugins' own responses;
// - error masking: a thrown plain Error becomes "Unexpected error." with
//   code INTERNAL_SERVER_ERROR; a thrown GraphQLError is kept;
// - the plugin hooks the lessons use: onRequest (endResponse) and onValidate
//   (addValidationRule).
import { makeExecutableSchema } from '@graphql-tools/schema';
import { GraphQLError, execute, parse, specifiedRules, validate } from 'graphql';

export function createSchema({ typeDefs, resolvers }) {
  return makeExecutableSchema({ typeDefs, resolvers });
}

function isOriginalGraphQLError(e) {
  if (e instanceof GraphQLError)
    return e.originalError !== null && e.originalError !== undefined
      ? isOriginalGraphQLError(e.originalError)
      : true;
  return false;
}

export function maskError(error, message) {
  if (isOriginalGraphQLError(error)) return error;
  const extensions = { code: 'INTERNAL_SERVER_ERROR', unexpected: true };
  if (error instanceof GraphQLError) {
    if (error.extensions && error.extensions.http) extensions.http = error.extensions.http;
    return new GraphQLError(message, {
      nodes: error.nodes,
      source: error.source,
      positions: error.positions,
      path: error.path,
      extensions,
    });
  }
  return new GraphQLError(message, { extensions });
}

class Headers {
  constructor(init = {}) {
    this.map = new Map();
    for (const [k, v] of Object.entries(init)) this.map.set(k.toLowerCase(), String(v));
  }
  get(name) {
    return this.map.has(name.toLowerCase()) ? this.map.get(name.toLowerCase()) : null;
  }
  has(name) {
    return this.map.has(name.toLowerCase());
  }
  set(name, value) {
    this.map.set(name.toLowerCase(), String(value));
  }
}

export class Response {
  constructor(body, init = {}) {
    this.body = body ?? '';
    this.status = init.status ?? 200;
    this.headers = new Headers(init.headers ?? {});
  }
  async text() {
    return typeof this.body === 'string' ? this.body : JSON.stringify(this.body);
  }
  async json() {
    return JSON.parse(await this.text());
  }
}

class Request {
  constructor(url, init = {}) {
    this.url = url;
    this.method = (init.method ?? 'GET').toUpperCase();
    this.headers = new Headers(init.headers ?? {});
    this._body = init.body ?? '';
  }
  async text() {
    return this._body;
  }
  async json() {
    return JSON.parse(this._body);
  }
}

const fetchAPI = { Response, Request, Headers };

/** The JSON yoga sends: internals (http, unexpected) left out. */
function publicError(err) {
  const json = typeof err.toJSON === 'function' ? err.toJSON() : { message: err.message };
  if (json.extensions) {
    const { http: _http, unexpected: _unexpected, ...rest } = json.extensions;
    if (Object.keys(rest).length) json.extensions = rest;
    else delete json.extensions;
  }
  return json;
}

function statusFor(result, isApplicationJson) {
  let status;
  let unexpected = false;
  if (result.errors && result.errors.length) {
    for (const error of result.errors) {
      const http = error.extensions && error.extensions.http;
      if (http) {
        if (isApplicationJson && http.spec) continue;
        if (http.status && (!status || http.status > status)) status = http.status;
      } else if (
        !isOriginalGraphQLError(error) ||
        (error.extensions && error.extensions.unexpected)
      ) {
        unexpected = true;
      }
    }
  } else status = 200;
  if (!status) status = unexpected && !('data' in result) ? 500 : 200;
  return status;
}

function withHttp(error, code, status) {
  const extensions = { ...(error.extensions ?? {}) };
  extensions.code = extensions.code ?? code;
  extensions.http = { spec: true, status, ...(extensions.http ?? {}) };
  return new GraphQLError(error.message, {
    nodes: error.nodes,
    source: error.source,
    positions: error.positions,
    path: error.path,
    originalError: error.originalError,
    extensions,
  });
}

export function createYoga({ schema, context, plugins = [], maskedErrors }) {
  const mask =
    maskedErrors === false
      ? (e) => e
      : (e) =>
          (maskedErrors && typeof maskedErrors === 'object' && maskedErrors.maskError
            ? maskedErrors.maskError
            : maskError)(e, 'Unexpected error.', false);

  const respond = (result, accept) => {
    const isApplicationJson =
      accept === 'application/json' && !!(result.errors && result.errors.length);
    const status = statusFor(result, isApplicationJson);
    const body = { ...result };
    if (body.errors) body.errors = body.errors.map(publicError);
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': `${accept}; charset=utf-8` },
    });
  };

  async function handle(request) {
    const acceptHeader = request.headers.get('accept') ?? '';
    const accept = acceptHeader.includes('application/graphql-response+json')
      ? 'application/graphql-response+json'
      : 'application/json';

    let ended = null;
    for (const p of plugins) {
      if (p.onRequest) {
        await p.onRequest({ request, fetchAPI, endResponse: (res) => (ended = res) });
        if (ended) return ended;
      }
    }

    let params;
    try {
      params = await request.json();
    } catch {
      return respond(
        {
          errors: [
            new GraphQLError('POST body sent invalid JSON.', {
              extensions: { http: { spec: true, status: 400 } },
            }),
          ],
        },
        accept,
      );
    }
    const query = params.query;
    if (typeof query !== 'string' || !query.trim()) {
      return respond(
        {
          errors: [
            new GraphQLError('Must provide query string.', {
              extensions: { http: { spec: true, status: 400 } },
            }),
          ],
        },
        accept,
      );
    }

    let document;
    try {
      document = parse(query);
    } catch (e) {
      const err = e instanceof GraphQLError ? e : new GraphQLError(String(e && e.message));
      return respond({ errors: [withHttp(err, 'GRAPHQL_PARSE_FAILED', 400)] }, accept);
    }

    const rules = [...specifiedRules];
    for (const p of plugins) {
      if (p.onValidate) p.onValidate({ addValidationRule: (rule) => rules.push(rule), params });
    }
    const validationErrors = validate(schema, document, rules);
    if (validationErrors.length) {
      return respond(
        { errors: validationErrors.map((e) => withHttp(e, 'GRAPHQL_VALIDATION_FAILED', 400)) },
        accept,
      );
    }

    let contextValue;
    try {
      const own = typeof context === 'function' ? await context({ request, params }) : context;
      contextValue = { request, params, ...(own ?? {}) };
    } catch (e) {
      return respond({ errors: [mask(e)] }, accept);
    }

    let result;
    try {
      result = await execute({
        schema,
        document,
        contextValue,
        variableValues: params.variables ?? undefined,
        operationName: params.operationName ?? undefined,
      });
    } catch (e) {
      return respond({ errors: [mask(e)] }, accept);
    }
    if (result.errors && result.errors.length) {
      result = { ...result, errors: result.errors.map((e) => mask(e)) };
    }
    return respond(result, accept);
  }

  return {
    fetch: async (url, init = {}) => handle(new Request(url, init)),
  };
}

// Checks build requests themselves (new Request(...)) as on Node 18+.
if (typeof globalThis.Request === 'undefined') globalThis.Request = Request;
if (typeof globalThis.Response === 'undefined') globalThis.Response = Response;
if (typeof globalThis.Headers === 'undefined') globalThis.Headers = Headers;
