import { randomUUID } from 'node:crypto';
import { app } from '@azure/functions';
import { files } from './store.mjs';

app.http('createFile', {
  methods: ['POST'],
  route: 'files',
  authLevel: 'function',
  handler: async (request, context) => {
    const body = await request.json().catch(() => null);
    const name = body?.name;
    if (typeof name !== 'string' || !name.trim()) {
      return { status: 400, jsonBody: { error: 'Send JSON with a "name".' } };
    }
    const file = { id: randomUUID(), name };
    files.set(file.id, file);
    context.log(`created file ${file.id}`);
    return { status: 201, jsonBody: file, headers: { Location: `/api/files/${file.id}` } };
  },
});

app.http('getFile', {
  methods: ['GET'],
  route: 'files/{id}',
  authLevel: 'anonymous',
  handler: async (request) => {
    const file = files.get(request.params.id);
    if (!file) return { status: 404, jsonBody: { error: 'There is no such file.' } };
    return { jsonBody: file };
  },
});
