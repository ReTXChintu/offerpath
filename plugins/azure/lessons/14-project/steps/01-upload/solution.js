import { createHash } from 'node:crypto';
import { app } from '@azure/functions';
import { jobs, uploads } from './azure.mjs';

app.http('upload', {
  methods: ['POST'],
  route: 'files',
  authLevel: 'function',
  handler: async (request, context) => {
    const name = request.query.get('name');
    const body = Buffer.from(await request.arrayBuffer());
    if (!name) return { status: 400, jsonBody: { error: 'Add the file name: ?name=report.txt' } };
    if (!body.length) return { status: 400, jsonBody: { error: 'The file is empty.' } };

    const id = createHash('sha256').update(body).digest('hex').slice(0, 16);
    await uploads.getBlockBlobClient(`${id}.txt`).uploadData(body, {
      blobHTTPHeaders: { blobContentType: 'text/plain; charset=utf-8' },
    });
    const message = JSON.stringify({ id, name });
    await jobs.sendMessage(Buffer.from(message).toString('base64'));

    context.log(`accepted ${id} (${body.length} bytes)`);
    return { status: 202, jsonBody: { id, status: `/api/files/${id}` } };
  },
});
