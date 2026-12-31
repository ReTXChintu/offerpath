export async function startImport({ consumer, save }, { every }) {
  await consumer.connect();
  await consumer.subscribe({ topic: 'products', fromBeginning: true });

  await consumer.run({
    autoCommit: false,
    eachMessage: async ({ topic, partition, message }) => {
      if (Number(message.offset) % every === 0) {
        await consumer.commitOffsets([{ topic, partition, offset: message.offset }]);
      }
      await save(JSON.parse(message.value.toString()));
    },
  });
}
