import { app } from '@azure/functions';

app.storageQueue('count-words', {
  queueName: 'uploads',
  connection: 'Files',
  handler: async (message, context) => {
    context.log(`count the words of ${message.id}`);
  },
});
