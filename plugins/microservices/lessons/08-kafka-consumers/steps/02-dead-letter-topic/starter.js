export function createHandler({ producer, handle }, { attempts }) {
  return async function eachMessage({ topic, partition, message }) {
    const order = JSON.parse(message.value.toString());
    await handle(order);
  };
}
