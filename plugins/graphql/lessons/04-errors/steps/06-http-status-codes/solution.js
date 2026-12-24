// Each request has a `query` and optional `headers`.
const requests = {
  // 1) Everything is fine -> 200, data, no errors
  ok: { query: '{ users { name } }' },

  // 2) A resolver throws -> 200 with BOTH data and errors
  fieldError: { query: '{ users { name } ghost: user(id: "999") { name } }' },

  // 3) Broken syntax -> 400
  syntaxError: { query: '{ users { name }' },

  // 4) A field that does not exist -> 400
  validationError: { query: '{ users { nickname } }' },

  // 5) A wrong token -> rejected BEFORE GraphQL runs -> 401
  unauthenticated: { query: '{ users { name } }', headers: { authorization: 'Bearer wrong-token' } },

  // 6) The server crashes while creating the context -> 500
  serverCrash: { query: '{ users { name } }', headers: { 'x-simulate-crash': 'yes' } },
};
