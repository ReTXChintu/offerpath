import { app } from '@azure/functions';
import { results, uploads } from './azure.mjs';

app.storageQueue('process', {
  queueName: 'jobs',
  connection: 'AzureWebJobsStorage',
  handler: async ({ id, name }, context) => {
    const file = await uploads.getBlobClient(`${id}.txt`).downloadToBuffer();
    const words = file.toString('utf8').split(/\s+/).filter(Boolean).length;

    await results.upsertEntity({ partitionKey: 'files', rowKey: id, name, words });
    let totals = { files: 0, words: 0 };
    try {
      totals = await results.getEntity('files', 'totals');
    } catch {
      context.log('the first file');
    }
    await results.upsertEntity({ partitionKey: 'files', rowKey: 'totals', files: totals.files + 1, words: totals.words + words });
  },
});
