import { app } from '@azure/functions';
import { files } from './store.mjs';

app.http('getFile', {
  methods: ['GET'],
  route: 'files/{id}',
  authLevel: 'anonymous',
  handler: async (request, context) => {
    return { jsonBody: files.get(request.params.id) };
  },
});
