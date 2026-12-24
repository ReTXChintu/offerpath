import express from 'express';

const app = express();

const users = [
  { id: 1, first: 'Asha', last: 'Rao' },
  { id: 2, first: 'Ben', last: 'Okafor' },
];

// Version 1: name is one string.
const v1 = express.Router();
// TODO: add a middleware that sets the header "Deprecation: true" on every v1 response
v1.get('/users', (req, res) => {
  // TODO: return [{ id, name: "First Last" }]
  res.json(users);
});

// Version 2: first and last name are separate fields.
const v2 = express.Router();
// TODO: v2.get('/users', ...) returning [{ id, firstName, lastName }]

app.use('/v1', v1);
// TODO: mount v2 at /v2

// TODO: GET /users chooses the version from the "API-Version" header
//       ("1" or missing -> v1, "2" -> v2, anything else -> 400)

export default app;
