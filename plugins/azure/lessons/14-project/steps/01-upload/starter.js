import { app } from '@azure/functions';
import { jobs, uploads } from './azure.mjs';

app.http('upload', {
  methods: ['POST'],
  route: 'files',
  authLevel: 'function',
  handler: async (request, context) => {
    const name = request.query.get('name');
    return { status: 501, jsonBody: { error: `not finished: ${name}` } };
  },
});
