import { createYoga, maskError } from 'graphql-yoga';

/**
 * A GraphQL Yoga server (the same library many real apps use), with error masking on.
 * onMasked(error) is called with the REAL error each time a plain Error is hidden
 * from the client, so the playground can show it as a "server log".
 */
export function makeYoga({ schema, context, plugins = [], onMasked }) {
  return createYoga({
    schema,
    context,
    plugins,
    logging: false,
    graphiql: false,
    landingPage: false,
    maskedErrors: {
      maskError(error, message, isDev) {
        const masked = maskError(error, message, isDev);
        if (onMasked && masked?.message !== error?.message) onMasked(error?.originalError ?? error);
        return masked;
      },
    },
  });
}

/**
 * Sends one real HTTP-style POST /graphql request to the yoga server (in memory)
 * and returns { status, body, trips }.
 */
export async function httpRun(yoga, db, { query, variables, operationName, headers = {}, accept = 'application/graphql-response+json' }) {
  db?.resetTrips?.();
  const res = await yoga.fetch('http://localhost/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept, ...headers },
    body: JSON.stringify({ query, variables: variables ?? undefined, operationName: operationName ?? undefined }),
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body, trips: db ? db.trips.slice() : [] };
}
