// Each request has a `query` and optional `headers`.
const requests = {
  // 1) Everything is fine -> 200, data, no errors
  ok: { query: '{ users { name } }' },

  // 2) A resolver throws -> 200 with BOTH data and errors
  // TODO: ask for a user that does not exist
  fieldError: { query: '{ users { name } }' },

  // 3) Broken syntax -> 400
  // TODO: break the syntax
  syntaxError: { query: '{ users { name } }' },

  // 4) A field that does not exist -> 400
  // TODO: ask for a field that is not in the schema
  validationError: { query: '{ users { name } }' },

  // 5) A wrong token -> rejected BEFORE GraphQL runs -> 401
  // TODO: add the header authorization: 'Bearer wrong-token'
  unauthenticated: { query: '{ users { name } }', headers: {} },

  // 6) The server crashes while creating the context -> 500
  // TODO: add the header 'x-simulate-crash': 'yes'
  serverCrash: { query: '{ users { name } }', headers: {} },
};
