export async function startImport({ consumer, save }, { every }) {
  let sinceCommit = 0;
  await consumer.connect();
  await consumer.subscribe({ topic: 'products', fromBeginning: true });

  await consumer.run({
    autoCommit: false,
    eachMessage: async ({ topic, partition, message }) => {
      await save(JSON.parse(message.value.toString()));
      sinceCommit += 1;
      if (sinceCommit < every) return;
      const next = (BigInt(message.offset) + 1n).toString();
      await consumer.commitOffsets([{ topic, partition, offset: next }]);
      sinceCommit = 0;
    },
  });
}
