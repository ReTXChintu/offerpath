import { app } from '@azure/functions';
import { results, uploads } from './azure.mjs';

const PARTITION = 'files';
const MAX_TRIES = 20;

async function find(rowKey) {
  try {
    return await results.getEntity(PARTITION, rowKey);
  } catch (error) {
    if (error.statusCode === 404) return undefined;
    throw error;
  }
}

app.storageQueue('process', {
  queueName: 'jobs',
  connection: 'AzureWebJobsStorage',
  handler: async ({ id, name }, context) => {
    const file = await uploads.getBlobClient(`${id}.txt`).downloadToBuffer();
    const words = file.toString('utf8').split(/\s+/).filter(Boolean).length;

    for (let attempt = 1; ; attempt++) {
      if (await find(id)) {
        context.log(`${id} is already done`);
        return;
      }
      const totals = await find('totals');
      const next = {
        partitionKey: PARTITION,
        rowKey: 'totals',
        files: (totals?.files ?? 0) + 1,
        words: (totals?.words ?? 0) + words,
      };
      try {
        await results.submitTransaction([
          ['create', { partitionKey: PARTITION, rowKey: id, name, words }],
          totals ? ['update', next, 'Merge', { etag: totals.etag }] : ['create', next],
        ]);
        context.log(`${id}: ${words} words`);
        return;
      } catch (error) {
        const lostTheRace = error.statusCode === 409 || error.statusCode === 412;
        if (!lostTheRace || attempt === MAX_TRIES) throw error;
      }
    }
  },
});
