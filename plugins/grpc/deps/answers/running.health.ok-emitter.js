import { EventEmitter } from 'node:events';
import grpc from '@grpc/grpc-js';

export function createHealth() {
  const all = { '': 'SERVING' };
  const changes = new EventEmitter();
  return {
    set(service, value) {
      all[service] = value;
      changes.emit('change', service);
    },
    handlers: {
      Check({ request: { service } }, callback) {
        if (Object.hasOwn(all, service)) return callback(null, { status: all[service] });
        callback({ code: grpc.status.NOT_FOUND });
      },
      Watch(call) {
        const { service } = call.request;
        const send = () => call.write({ status: all[service] ?? 'SERVICE_UNKNOWN' });
        const onChange = (name) => name === service && send();
        changes.on('change', onChange);
        call.on('cancelled', () => changes.off('change', onChange));
        send();
      },
    },
  };
}

export function shutdown({ server, health, drainMs, graceMs }) {
  health.set('', 'NOT_SERVING');
  return new Promise((resolve) => {
    setTimeout(() => {
      const hard = setTimeout(() => {
        server.forceShutdown();
        resolve();
      }, graceMs);
      server.tryShutdown(() => {
        clearTimeout(hard);
        resolve();
      });
    }, drainMs);
  });
}
