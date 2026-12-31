import { app, input, output } from '@azure/functions';

const upload = input.storageBlob({ path: 'uploads/{id}.txt', connection: 'Files' });

app.storageQueue('count-words', {
  queueName: 'uploads',
  connection: 'Files',
  extraInputs: [upload],
  return: output.storageBlob({ path: 'results/{id}.json', connection: 'Files' }),
  handler: async (message, context) => {
    const content = context.extraInputs.get(upload);
    if (content === null || content === undefined) throw new Error(`uploads/${message.id}.txt is not there yet`);
    const words = content.toString('utf8').split(/\s+/).filter(Boolean).length;
    context.log(`${message.id}: ${words} words`);
    return { id: message.id, words };
  },
});
