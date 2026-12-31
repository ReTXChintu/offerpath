import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

export function runWithId(id, fn) {
  return storage.run(id, fn);
}

export function log(write, event, fields = {}) {
  write(JSON.stringify({ requestId: storage.getStore(), event, ...fields }));
}

export function call(net, service, request) {
  const headers = { ...request.headers, 'x-request-id': storage.getStore() };
  return net.request(service, { ...request, headers });
}

export function publish(channel, queue, data) {
  channel.sendToQueue(queue, Buffer.from(JSON.stringify(data)), {
    correlationId: storage.getStore(),
  });
}

export function onMessage(handler) {
  return (msg) => {
    const data = JSON.parse(msg.content.toString());
    return runWithId(msg.properties.correlationId, () => handler(data, msg));
  };
}
