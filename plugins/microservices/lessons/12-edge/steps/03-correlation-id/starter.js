let currentId;

export async function runWithId(id, fn) {
  currentId = id;
  return fn();
}

export function log(write, event, fields = {}) {
  write(JSON.stringify({ requestId: currentId, event, ...fields }));
}

export function call(net, service, request) {
  return net.request(service, request);
}

export function publish(channel, queue, data) {
  channel.sendToQueue(queue, Buffer.from(JSON.stringify(data)));
}

export function onMessage(handler) {
  return (msg) => handler(JSON.parse(msg.content.toString()), msg);
}
