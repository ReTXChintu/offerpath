export function createHandler({ producer, handle }, { attempts }) {
  return async function eachMessage({ topic, partition, message }) {
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        await handle(JSON.parse(message.value.toString()));
        return;
      } catch (error) {
        lastError = error;
      }
    }
    await producer.send({
      topic: `${topic}.dlt`,
      messages: [
        {
          key: message.key,
          value: message.value,
          headers: {
            'original-topic': topic,
            'original-partition': String(partition),
            'original-offset': message.offset,
            error: String(lastError.message),
          },
        },
      ],
    });
  };
}
